import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { L, toast } from '../../ds';
import { Shell } from '../../app/Shell';
import { getDb, useDb } from '../../store/db';
import type { Billing, ChargeLine, Invoice, ServiceKey } from '../../store/types';
import { INVOICE_LABEL, SERVICE_LABEL } from '../../store/billingRef';
import { countryCode, portLabel } from '../../store/orderRef';
import { ActivityPage, HOME, ModalForm } from '../../engine/pages';
import { DiscardConfirm } from '../../engine/Confirm';
import { fmtDate, uid } from '../../lib/format';
import { NotFound } from '../common';
import { ORDERS, orderShipper, shipperRef } from '../orders/logic';
import { kindTag } from '../orders/lists';
import { BILLINGS, LEDGER, billingBlockedReason, billingFor, canBill, hasCa, hasFf, newBilling, previewSubmit, saveDraft, submitBilling, type Draft } from './actions';
import { billingErrors, billingTotals, countsAsCarrier, money, refreshPlan, round2, type SectionTotals } from './calc';
import { NewTag } from '../../engine/newTag';
import { InvoicePdf, orderTax } from './invoices';

const pick = (b: Billing): Draft => ({ lines: b.lines, tax: b.tax, arrangement: b.arrangement, exchangeRate: b.exchangeRate, rateDate: b.rateDate });
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

export function BillingPage() {
  const { id } = useParams();
  const db = useDb();
  const o = db.orders.find((x) => x.id === id);
  if (!o) return <NotFound module="Order Billings" href={BILLINGS} />;
  if (!canBill(o)) return <BillingBlocked orderId={o.id} />;
  return <BillingEditor key={o.id} orderId={o.id} />;
}

function BillingBlocked({ orderId }: { orderId: string }) {
  const db = useDb();
  const nav = useNavigate();
  const o = db.orders.find((x) => x.id === orderId)!;
  return (
    <Shell width="detail">
      <L.PageHeader variant="detail" breadcrumb={[HOME, { label: 'Order Billings', href: BILLINGS }, { label: o.orderId }]} title={o.orderId} onBack={() => nav(BILLINGS)} backLabel="Back to Order Billings" />
      <section className="lt-card ca-tab-empty">
        <L.EmptyState icon="hourglass_top" title="This order isn’t ready to bill" description={billingBlockedReason(o)} action={{ label: 'View order', icon: 'inventory_2', variant: 'primary', onClick: () => nav(`${ORDERS}/${o.id}`) }} />
      </section>
    </Shell>
  );
}

function BillingEditor({ orderId }: { orderId: string }) {
  const db = useDb();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const o = db.orders.find((x) => x.id === orderId)!;
  const stored = billingFor(db, o.id);
  const fresh = useRef<Billing>(newBilling(o));
  const base = stored || fresh.current;
  const [d, setD] = useState<Draft>(() => pick(base));
  useEffect(() => { setD(pick(base)); }, [base.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !same(d, pick(base));
  const submitted = base.status === 'submitted';
  const lc = o.shipperKind === 'LC';
  const shipper = orderShipper(db, o);

  const [showErr, setShowErr] = useState<'draft' | 'submit' | null>(null);
  const allErr = billingErrors(d, showErr === 'submit');
  const err = showErr ? allErr : {};
  const [ask, setAsk] = useState(false);
  const [add, setAdd] = useState<ServiceKey | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [working, setWorking] = useState<null | 'draft' | 'submit'>(null);
  const [pdf, setPdf] = useState<{ inv: Invoice; tax: boolean } | null>(null);

  const tabs = [...(hasCa(o) ? ['ca'] : []), ...(hasFf(o) ? ['ff'] : []), 'invoice', 'invoices'];
  const tab = tabs.includes(sp.get('tab') || '') ? sp.get('tab')! : tabs[0];
  const goTab = (t: string) => setSp((s) => { s.set('tab', t); return s; }, { replace: true });

  const t = billingTotals(d);
  const setLines = (rows: ChargeLine[]) => {
    setD((s) => ({
      ...s,
      lines: s.lines.map((l) => {
        const r = rows.find((x) => x.id === l.id);
        if (!r) return l;
        const clean = (v: unknown) => (v === null || v === undefined || v === '' ? null : Math.max(0, Number(v)));
        const next = { ...r, actualPaid: clean(r.actualPaid), billToShipper: clean(r.billToShipper) };
        // Unchecking Same as paid starts Bill to shipper from Actual paid.
        if (l.same && !next.same && next.billToShipper === null) next.billToShipper = next.actualPaid;
        return next;
      }),
    }));
  };
  const setTax = (k: ServiceKey, f: 'serviceAmount' | 'salesTax', v: number | null) => setD((s) => ({ ...s, tax: { ...s.tax, [k]: { ...s.tax[k], [f]: v === null ? null : Math.max(0, v) } } }));
  const removeLine = (lid: string) => setD((s) => ({ ...s, lines: s.lines.filter((l) => l.id !== lid) }));

  const leave = () => (dirty ? setAsk(true) : nav(BILLINGS));
  const firstErrTab = (e: Record<string, string>) => {
    const k = Object.keys(e)[0];
    if (!k) return null;
    if (k.startsWith('ca.')) return 'ca';
    if (k.startsWith('ff.')) return 'ff';
    return 'invoice';
  };
  const onDraft = () => {
    const e = billingErrors(d, false);
    if (Object.keys(e).length) { setShowErr('draft'); goTab(firstErrTab(e)!); return; }
    setWorking('draft');
    setTimeout(() => { saveDraft(o, base, d); setWorking(null); setShowErr(null); toast.success('Billing saved as draft', `${o.orderId} · nothing is issued or posted until you submit`); }, 500);
  };
  const onSubmit = () => {
    const e = billingErrors(d, true);
    if (Object.keys(e).length) {
      setShowErr('submit');
      goTab(firstErrTab(e)!);
      if (e.total) toast.danger('Nothing to bill yet', e.total);
      return;
    }
    setShowErr(null);
    setConfirm(true);
  };
  const doSubmit = () => {
    setConfirm(false);
    setWorking('submit');
    setTimeout(() => {
      const r = submitBilling(o, base, d, preview!.plan);
      setWorking(null);
      const ledger = r.delta === 0 ? 'No ledger change' : `${r.delta > 0 ? '+' : '−'}${money(Math.abs(r.delta))} posted to ${r.shipper}’s ledger`;
      toast.success(submitted ? 'Billing changes submitted' : lc ? 'Billing submitted to the exporter' : 'Billing submitted', `${r.numbers.join(', ')} · ${ledger}`);
      goTab('invoices');
    }, 1100);
  };

  /* ---------- Order summary (above the tabs) ---------- */
  const line = db.lines.find((l) => l.id === o.booking?.lineId);
  const vessel = db.vessels.find((v) => v.id === o.vessel?.vesselId);
  const carriers = Array.from(new Set(o.containers.map((c) => db.companies.find((x) => x.id === c.companyId)?.name).filter(Boolean)));
  const commodity = o.commodityCategory;
  const summary = (
    <L.DetailsCard title="Order Summary" icon="inventory_2" columns={4} items={[
      { label: 'Shipper', value: <a className="ca-link" href={`${LEDGER}/${shipperRef(o.shipperKind, o.shipperId)}`}>{shipper?.name} ({o.shipperKind})</a> },
      { label: 'Container No(s).', value: o.containers.map((c) => c.containerNo).join(', ') },
      { label: 'Packaging', value: `${o.containers.length} × ${o.packagingType || o.packaging}` },
      { label: 'Booking No.', value: o.booking?.bookingNo },
      { label: 'Origin (Port of Loading)', value: o.vessel ? `${portLabel(o.vessel.port)}, PK` : undefined },
      { label: 'Destination', value: `${o.destinationPort}, ${o.destinationCountry}`, flag: countryCode(o.destinationCountry) },
      { label: 'Vessel · Voyage', value: vessel ? `${vessel.name} · ${o.vessel?.voyageNo}` : undefined },
      ...(lc ? [{ label: 'GD Number', value: o.gd?.gdNumber }] : []),
      { label: 'Shipping Line', value: line?.name },
      { label: 'Carrier Provider', value: carriers.join(', ') || undefined },
      { label: 'Order Date', value: fmtDate(o.orderDate) },
      { label: 'Commodity', value: commodity },
    ]} />
  );

  /* ---------- Charge tables ---------- */
  const lineCols = (prefix: string, opts: { carrier?: boolean; decimals?: number } = {}) => [
    {
      id: 'head', label: 'Expense Head', width: '30%',
      format: (_v: unknown, r: ChargeLine) => (
        <span className={'ca-inline' + (r.additional ? ' ca-added' : '')}>
          <span>{r.head}</span>
          {r.additional ? <L.Tag kind={r.expenseType === 'carrier' ? 'carrier-service' : 'na'} /> : null}
        </span>
      ),
    },
    { id: 'actualPaid', label: 'Actual Paid', type: 'amount', prefix, decimals: opts.decimals, editable: true, width: '22%' },
    { id: 'same', label: 'Same as Paid', type: 'checkbox', width: 112 },
    { id: 'billToShipper', label: 'Bill to Shipper', type: 'amount', prefix, decimals: opts.decimals, editable: true, width: '22%', lockedWhen: (r: ChargeLine) => r.same, lockedValue: (r: ChargeLine) => r.actualPaid },
    ...(opts.carrier !== false ? [{ id: 'carrier', label: 'Carrier Cost', width: 120, compute: (r: ChargeLine) => countsAsCarrier(r), format: (v: unknown) => (v ? <L.Tag kind="carrier" /> : <span className="ca-muted">—</span>) }] : []),
    {
      id: 'rm', label: '', width: 56,
      format: (_v: unknown, r: ChargeLine) => (r.additional ? <L.IconButton icon="delete" label={`Remove ${r.head}`} size="sm" onClick={() => removeLine(r.id)} /> : null),
    },
  ];
  const table = (service: ServiceKey, currency: 'PKR' | 'USD', label: string) => {
    const rows = d.lines.filter((l) => l.service === service && l.currency === currency);
    if (!rows.length) return null;
    return (
      <L.EditableTable
        ariaLabel={label}
        columns={lineCols(currency, { carrier: service === 'ca' || currency === 'PKR' })}
        rows={rows}
        onChange={(next: ChargeLine[]) => setLines(next)}
      />
    );
  };
  const taxFields = (k: ServiceKey) => {
    const tx = d.tax[k];
    const pct = (tx.serviceAmount || 0) > 0 && (tx.salesTax || 0) > 0 ? `${round2(((tx.salesTax || 0) / (tx.serviceAmount || 1)) * 100)}%` : '';
    return (
      <div className="ca-bill__section">
      <h3 className="ca-bill__h">Sales tax</h3>
      <div className="ca-bill-tax">
        <div className="ca-field" id={`f-${k}.serviceAmount`}>
          <L.Field label="Service Amount" hint="Service charges billed to the shipper; also the taxable value." error={err[`${k}.serviceAmount`]}>
            <L.AmountInput prefix="PKR" value={tx.serviceAmount} onChange={(v: number | null) => setTax(k, 'serviceAmount', v)} />
          </L.Field>
        </div>
        <div className="ca-field" id={`f-${k}.salesTax`}>
          <L.Field label="Sales Tax Amount" qualifier="(optional)" hint="Leave blank or 0 for no tax invoice." error={err[`${k}.salesTax`]}>
            <L.AmountInput prefix="PKR" value={tx.salesTax} onChange={(v: number | null) => setTax(k, 'salesTax', v)} />
          </L.Field>
        </div>
        <div className="ca-field">
          <L.Field label="Sales Tax %" hint="Sales tax ÷ service amount × 100.">
            <L.TextInput className="ca-locked" icon="lock" value={pct ? pct.replace('%', '') .concat('%') : ''} readOnly disabled placeholder="—" />
          </L.Field>
        </div>
      </div>
      </div>
    );
  };
  const totals = (k: ServiceKey, s: SectionTotals) => (
    <L.SectionTotals className="ca-totals-bar" items={[
      ...(s.usd > 0 ? [{ label: 'USD Charges', value: money(s.usd, 'USD') }, { label: d.exchangeRate ? `In PKR at ${d.exchangeRate}` : 'In PKR (exchange rate not set)', value: d.exchangeRate ? money(round2(s.usd * d.exchangeRate)) : '—' }] : []),
      ...(k === 'ff' && s.pkr > 0 ? [{ label: 'PKR Charges', value: money(s.pkr) }] : []),
      ...(s.serviceAmount > 0 ? [{ label: 'Service Charges', value: money(s.serviceAmount) }] : []),
      { label: 'Subtotal', value: money(s.subtotalPkr) },
      { label: 'Sales Tax', value: money(s.salesTax) },
      ...(s.carrier > 0 ? [{ label: 'Carrier Cost (Actual Paid)', value: money(s.carrier) }] : []),
      { label: `${k === 'ca' ? 'Clearance Agent' : 'Freight Forwarding'} total`, value: money(s.total) },
    ]} />
  );
  const plugin = d.lines.find((l) => l.currency === 'DAYS');

  const caTab = {
    id: 'ca', label: 'Clearance Agent Services (PKR)',
    actions: [{ icon: 'add', label: 'Add Charges (PKR)', onClick: () => setAdd('ca') }],
    content: (
      <div className="ca-bill ca-bill--flush">
        {table('ca', 'PKR', 'Clearance Agent charges')}
        {taxFields('ca')}
        {totals('ca', t.ca)}
      </div>
    ),
  };
  const ffTab = {
    id: 'ff', label: 'Freight Forwarding Services (USD)',
    actions: [{ icon: 'add', label: 'Add Charges (PKR)', onClick: () => setAdd('ff') }],
    content: (
      <div className="ca-bill ca-bill--flush">
        <h3 className="ca-bill__h ca-bill__band">Charges in USD</h3>
        {table('ff', 'USD', 'Freight forwarding charges in USD')}
        <h3 className="ca-bill__h ca-bill__band">Charges in PKR</h3>
        {table('ff', 'PKR', 'Freight forwarding charges in PKR')}
        {plugin ? (
          <div className="ca-bill-tax ca-bill__section">
            <div className="ca-field">
              <L.Field label="Plugin Days" hint="A count shown on the invoice. It isn’t added to any total.">
                <L.AmountInput prefix="Days" decimals={0} value={plugin.actualPaid} onChange={(v: number | null) => setLines([{ ...plugin, actualPaid: v, same: true }])} />
              </L.Field>
            </div>
          </div>
        ) : null}
        {taxFields('ff')}
        {totals('ff', t.ff)}
      </div>
    ),
  };

  /* ---------- Invoice tab ---------- */
  const draftPlan = useMemo(() => previewSubmit(getDb(), base, d), [d.arrangement, base.updatedAt, t.ca.total > 0, t.ff.total > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = confirm ? { ...draftPlan, plan: refreshPlan(draftPlan.plan, d), totals: t, delta: round2(t.total - base.postedTotal) } : null;
  const planAmounts = (k: string) => (k === 'consolidated' ? t.total : t[k as ServiceKey].total);
  const delta = round2(t.total - base.postedTotal);
  const invoiceTab = {
    id: 'invoice', label: 'Invoice',
    content: (
      <div className="ca-bill">
        <div className="ca-bill-grid">
          <div className="ca-field">
            <L.Field label="Invoice Arrangement" required>
              <L.RadioGroup direction="column" value={d.arrangement} onChange={(v: string) => setD((s) => ({ ...s, arrangement: v as Draft['arrangement'] }))}
                options={[
                  { value: 'consolidated', label: 'Consolidated', description: 'One sales invoice for both services' },
                  { value: 'separate', label: 'Separate', description: 'One invoice per service; clearing can be billed before freight' },
                ]} />
            </L.Field>
          </div>
          <div className="ca-field" id="f-exchangeRate">
            <L.Field label="Exchange Rate (USD 1 =)" required={t.needsRate} hint="Applies to both service sections" error={err.exchangeRate}>
              <L.AmountInput prefix="PKR" value={d.exchangeRate} onChange={(v: number | null) => setD((s) => ({ ...s, exchangeRate: v === null ? null : Math.max(0, v) }))} />
            </L.Field>
          </div>
          <div className="ca-field" id="f-rateDate">
            <L.Field label="Rate Date" required={t.needsRate} error={err.rateDate}>
              <L.DatePicker value={d.rateDate} onChange={(v: string) => setD((s) => ({ ...s, rateDate: v || '' }))} />
            </L.Field>
          </div>
        </div>
        <h3 className="ca-bill__h">{submitted ? 'Invoices on submit' : 'Invoices to be issued'}</h3>
        {draftPlan.plan.length ? (
          <div className="ca-bill-inv">
            {draftPlan.plan.map((p) => (
              <L.InvoicePreviewRow key={p.kind} type={INVOICE_LABEL[p.kind]} newNumber={p.number}
                currentNumber={p.replaces?.length ? p.replaces.join(', ') : undefined} amount={money(planAmounts(p.kind))}
                icon={p.kind === 'ff' ? 'directions_boat' : 'receipt_long'} />
            ))}
          </div>
        ) : <L.EmptyState compact icon="receipt_long" title="No invoice yet" description="Enter the charges to bill in the service tabs." />}
        <p className="ca-bill__lead">
          {draftPlan.changed ? 'Changing the arrangement issues new invoice numbers. The current ones are kept as Replaced.' : submitted ? 'The arrangement is unchanged, so the invoice numbers stay the same and only the amounts update.' : 'Invoice numbers are confirmed when you submit.'}
        </p>
        <L.SectionTotals items={[
          ...(hasCa(o) ? [{ label: 'Clearance Agent Services', value: money(t.ca.total) }] : []),
          ...(hasFf(o) ? [{ label: 'Freight Forwarding Services', value: money(t.ff.total) }] : []),
          { label: 'Carrier Cost (From Actual Paid)', value: money(t.carrier) },
          ...(submitted ? [{ label: 'Already Posted to the Ledger', value: money(base.postedTotal) }, { label: 'Ledger Change On Submit', value: `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${money(Math.abs(delta))}` }] : []),
          { label: 'Total Billed', value: money(t.total) },
        ]} />
      </div>
    ),
  };

  /* ---------- Sales Invoices tab ---------- */
  const history = [...base.invoices].sort((a, b) => (a.status === b.status ? b.issuedAt.localeCompare(a.issuedAt) : a.status === 'current' ? -1 : 1));
  const invoicesTab = {
    id: 'invoices', label: 'Sales Invoices', count: history.length,
    content: history.length ? (
      <L.InvoiceHistoryTable rows={history.map((i) => ({
        id: i.number, number: i.number, date: fmtDate(i.issuedAt), amount: money(i.amount), status: i.status,
        replacedBy: i.replacedBy, replacedByHref: `${BILLINGS}/${o.id}?tab=invoices`, noSalesTax: !(orderTax(base).total > 0),
        onSales: () => setPdf({ inv: i, tax: false }), onTax: () => setPdf({ inv: i, tax: true }),
      }))} />
    ) : (
      <>
        <L.InvoiceHistoryTable rows={[]} />
        <div className="ca-tab-empty"><L.EmptyState icon="receipt" title="No sales invoices yet" description="Invoices are issued when you submit the billing." /></div>
      </>
    ),
  };

  const allTabs = [hasCa(o) ? caTab : null, hasFf(o) ? ffTab : null, invoiceTab, invoicesTab].filter(Boolean) as { id: string }[];
  const primaryLabel = submitted ? 'Submit changes' : lc ? 'Submit to Exporter' : 'Submit Billing';
  const status = submitted ? <L.StatusBadge status="active" label="Submitted" tone="success" /> : stored ? <L.StatusBadge status="draft" label="Draft" /> : <L.StatusBadge status="pending" label="Not started" tone="neutral" />;
  return (
    <Shell width="detail">
      <L.PageHeader
        variant="detail"
        breadcrumb={[HOME, { label: 'Order Billings', href: BILLINGS }, { label: o.orderId }]}
        title={o.orderId}
        status={<span className="ca-inline">{status}{kindTag(o.shipperKind)}</span>}
        onBack={leave}
        backLabel="Back to Order Billings"
        actions={[
          <L.Button key="ac" icon="history" label="Activity" onClick={() => nav(`${BILLINGS}/${o.id}/activity`)} />,
          ...(!submitted ? [<L.Button key="dr" icon="draft" label="Save as Draft" loading={working === 'draft'} disabled={!dirty} disabledReason="No changes to save" onClick={onDraft} />] : []),
          <L.Button key="sb" variant="primary" icon="send" label={primaryLabel} disabled={submitted && !dirty} disabledReason="No changes to submit" loading={working === 'submit'} onClick={onSubmit} />,
        ]}
      />
      {summary}
      <L.DetailTabs tabs={allTabs} value={tab} onChange={goTab} />

      <AddCharges service={add} onClose={() => setAdd(null)} onAdd={(l) => { setD((s) => ({ ...s, lines: [...s.lines, l] })); setAdd(null); }} />
      {preview ? (
        <L.Modal
          open={confirm}
          size="md"
          icon="send"
          title={submitted ? 'Submit billing changes?' : lc ? 'Submit billing to the exporter?' : 'Submit billing?'}
          description={lc ? `${shipper?.name} sees the invoices in their workspace once you submit.` : `The invoices are issued to ${shipper?.name}.`}
          onClose={() => setConfirm(false)}
          onCancel
          primary={{ label: primaryLabel, icon: 'send', onClick: doSubmit }}
        >
          <div className="ca-bill-confirm">
            {preview.plan.map((p) => (
              <L.InvoicePreviewRow key={p.kind} type={INVOICE_LABEL[p.kind]} newNumber={p.number} currentNumber={p.replaces?.length ? p.replaces.join(', ') : undefined} amount={money(p.amount)} icon={p.kind === 'ff' ? 'directions_boat' : 'receipt_long'} />
            ))}
            <L.SectionTotals items={[
              { label: 'Carrier Cost', value: money(preview.totals.carrier) },
              { label: preview.first ? 'Posted to the shipper ledger' : 'Ledger change', value: preview.delta === 0 ? 'No change' : `${preview.delta > 0 ? '+' : '−'}${money(Math.abs(preview.delta))}` },
              { label: 'Total Billed', value: money(preview.totals.total) },
            ]} />
            {preview.changed ? <p className="ca-bill__lead">{`${preview.plan[0].replaces!.join(' and ')} will be marked Replaced. ${preview.delta === 0 ? 'The amount is the same, so nothing is posted to the ledger.' : 'Only the difference is posted to the ledger.'}`}</p> : null}
          </div>
        </L.Modal>
      ) : null}
      {working === 'submit' ? <L.GeneratingCard title="Issuing invoices…" text={`${o.orderId} · posting to ${shipper?.name}’s ledger`} /> : null}
      {pdf ? <InvoicePdf db={db} order={o} invoice={pdf.inv} billing={base} tax={pdf.tax} onClose={() => setPdf(null)} /> : null}
      <DiscardConfirm open={ask} onKeep={() => setAsk(false)} onDiscard={() => { setAsk(false); nav(BILLINGS); }} />
    </Shell>
  );
}

/* ---------- Add Charges (PKR) ---------- */
function AddCharges({ service, onClose, onAdd }: { service: ServiceKey | null; onClose: () => void; onAdd: (l: ChargeLine) => void }) {
  const blank = { type: 'carrier' as 'carrier' | 'na', label: '', amount: null as number | null, same: true, bill: null as number | null };
  const [v, setV] = useState(blank);
  const [tried, setTried] = useState(false);
  useEffect(() => { if (service) { setV(blank); setTried(false); } }, [service]); // eslint-disable-line react-hooks/exhaustive-deps
  const errs = {
    label: !v.label.trim() ? 'Enter a label for this charge' : v.label.trim().length > 60 ? 'Keep the label under 60 characters' : '',
    amount: !(v.amount && v.amount > 0) ? 'Enter an amount greater than zero' : '',
    bill: !v.same && !(v.bill !== null && v.bill >= 0) ? 'Enter the amount to bill the shipper' : '',
  };
  const save = () => {
    setTried(true);
    if (errs.label || errs.amount || errs.bill) return;
    onAdd({ id: uid('lx'), head: v.label.trim(), service: service!, currency: 'PKR', actualPaid: v.amount, same: v.same, billToShipper: v.same ? null : v.bill, additional: true, expenseType: v.type });
    toast.success('Charge added', `${v.label.trim()} · save or submit to keep it`);
  };
  const dirty = JSON.stringify(v) !== JSON.stringify(blank);
  return (
    <ModalForm open={!!service} title="Add Charges (PKR)" description={service ? `Adds a line to ${SERVICE_LABEL[service]}.` : ''} dirty={dirty} onClose={onClose} onSave={save}>
      <div className="ca-field">
        <L.Field label="Expense Type" required qualifier={<NewTag features={['expenseType']} compact />} hint="Carrier Service counts toward the order’s carrier cost">
          <L.RadioGroup direction="row" value={v.type} onChange={(x: string) => setV({ ...v, type: x as 'carrier' | 'na' })} options={[{ value: 'carrier', label: 'Carrier Service' }, { value: 'na', label: 'N/A' }]} />
        </L.Field>
      </div>
      <div className="ca-field" id="f-label">
        <L.Field label="Label" required error={tried ? errs.label : ''}>
          <L.TextInput value={v.label} placeholder="e.g. Labour charges" onChange={(x: string) => setV({ ...v, label: x })} />
        </L.Field>
      </div>
      <div className="ca-field" id="f-amount">
        <L.Field label="Amount (Actual Paid)" required error={tried ? errs.amount : ''}>
          <L.AmountInput prefix="PKR" value={v.amount} onChange={(x: number | null) => setV({ ...v, amount: x })} />
        </L.Field>
      </div>
      <L.CheckboxField label="Bill to shipper same as paid" checked={v.same} onChange={(x: boolean) => setV({ ...v, same: x, bill: x ? null : v.amount })} />
      {!v.same ? (
        <div className="ca-field" id="f-bill">
          <L.Field label="Bill to Shipper" required error={tried ? errs.bill : ''}>
            <L.AmountInput prefix="PKR" value={v.bill} onChange={(x: number | null) => setV({ ...v, bill: x })} />
          </L.Field>
        </div>
      ) : null}
    </ModalForm>
  );
}

export function BillingActivity() {
  const { id } = useParams();
  const db = useDb();
  const o = db.orders.find((x) => x.id === id);
  if (!o) return <NotFound module="Order Billings" href={BILLINGS} />;
  return <ActivityPage title="Activity" crumbs={[HOME, { label: 'Order Billings', href: BILLINGS }, { label: o.orderId, href: `${BILLINGS}/${o.id}` }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'billing' && a.recordId === o.id)} />;
}
export function BillingsActivity() {
  const db = useDb();
  const name = (rid: string) => db.orders.find((o) => o.id === rid)?.orderId;
  return <ActivityPage title="Activity" crumbs={[HOME, { label: 'Order Billings', href: BILLINGS }, { label: 'Activity' }]}
    entries={db.activity.filter((a) => a.module === 'billing').map((a) => ({ ...a, text: name(a.recordId) && !a.text.includes(name(a.recordId)!) ? `${a.text} · ${name(a.recordId)}` : a.text }))} />;
}

