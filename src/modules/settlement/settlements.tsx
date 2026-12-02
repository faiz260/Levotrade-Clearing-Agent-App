import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { L, toast } from '../../ds';
import { getDb, useDb } from '../../store/db';
import { ExportButton, FormPage, HOME, ListPage } from '../../engine/pages';
import { Grid } from '../../engine/form';
import { todayISO } from '../../lib/format';
import { NotFound } from '../common';
import { LEDGER, allocate, unpaidOrders } from '../billing/actions';
import { money, round2, shipperBalance } from '../billing/calc';
import { parseRef, shipperRef, shipperView } from '../orders/logic';
import { kindTag } from '../orders/lists';
import { CARRIER_LEDGER, CATEGORY_LABEL, PAYMENT_TYPES, SETTLEMENTS, carrierBalance, carrierCode, dmy, outsourced, payType, settlementRows, type Category, type SettlementRow } from './calc';
import { editCarrierPayment, editShipperSettlement, payCarrier, receiveFromShipper } from './actions';
import { NewTag } from '../../engine/newTag';
import { FileSlot } from './ui';

const TITLE = 'Settlements';
const catTag = (c: Category) => <L.Tag label={c === 'shipper' ? 'Receive from Shipper' : c === 'carrier' ? 'Pay to Carrier' : 'Pay to Freight Forwarder'} color={c === 'shipper' ? 'green' : 'orange'} />;

/* ================= Settlements listing (FR-11-UC-02) ================= */
export function SettlementsList() {
  const db = useDb();
  const nav = useNavigate();
  const rows = settlementRows(db).map((r, i, all) => ({ ...r, n: all.length - i, categoryKey: r.category, kind: r.partyKind || '', with: r.partyKind ? `${r.party}` : r.party, shipper: r.partyKind ? r.partyRef : '' }));
  type Row = (typeof rows)[number];
  const shipperOptions = Array.from(new Map(rows.filter((r) => r.shipper).map((r) => [r.shipper, r.party])).entries()).map(([value, label]) => ({ value, label }));
  const today = todayISO();
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const recM = rows.filter((r) => r.category === 'shipper' && r.date >= d30 && r.date <= today).reduce((s, r) => s + r.amount, 0);
  const payM = rows.filter((r) => r.category === 'carrier' && r.date >= d30 && r.date <= today).reduce((s, r) => s + r.amount, 0);
  const whole = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;
  return (
    <ListPage
      title={TITLE}
      status={<NewTag features={['settlements']} />}
      loadingKey="settlements"
      activityHref={`${SETTLEMENTS}/activity`}
      stats={[
        { id: 'n', icon: 'account_balance', label: 'Settlements', value: rows.length },
        { id: 'rec', icon: 'stat-money', label: 'Received · last 30 days', value: whole(recM) },
        { id: 'pay', icon: 'local_shipping', label: 'Paid to carriers · last 30 days', value: whole(payM) },
        { id: 'att', icon: 'attach_file', label: 'With receipts attached', value: rows.filter((r) => r.attachment).length },
      ]}
      actions={[
        <ExportButton key="ex" fileName="settlements" headers={['Settlement ID', 'Category', 'Settlement With', 'Received/Paid On', 'Amount (PKR)', 'Payment Type', 'Cheque / Reference']}
          rows={() => rows.map((r) => [r.receiptNo, CATEGORY_LABEL[r.category], r.party, dmy(r.date), r.amount, r.method, r.reference])} />,
        <L.Button key="add" variant="primary" icon="add" label="Add Settlement" onClick={() => nav(`${SETTLEMENTS}/new`)} />,
      ]}
      table={{
        rows,
        searchPlaceholder: 'Search settlement ID',
        tabs: [
          { id: 'all', label: 'All', count: rows.length },
          { id: 'rec', label: 'Received', count: rows.filter((r) => r.category === 'shipper').length, filter: (r: Row) => r.category === 'shipper' },
          { id: 'paid', label: 'Paid', count: rows.filter((r) => r.category !== 'shipper').length, filter: (r: Row) => r.category !== 'shipper' },
        ],
        filters: [
          { id: 'categoryKey', label: 'Category', options: (Object.keys(CATEGORY_LABEL) as Category[]).map((k) => ({ value: k, label: CATEGORY_LABEL[k] })) },
          { id: 'kind', label: 'Shipper Type', options: [{ value: 'NLC', label: 'My Shippers (NLC)' }, { value: 'LC', label: 'Levotrade Shippers (LC)' }] },
          { id: 'shipper', label: 'Shipper', options: shipperOptions },
          { id: 'date', label: 'Date (From – To)', type: 'daterange', icon: 'calendar' },
        ],
        columns: [
          { id: 'n', label: '#', width: 56, priority: 'high', render: (r: Row) => <span className="type-table-cell ca-muted">{r.n}</span> },
          { id: 'receiptNo', label: 'Settlement ID', priority: 'high', width: 150, sticky: 'start', locked: true, render: (r: Row) => <span className="type-table-cell ca-strong">{r.receiptNo}</span> },
          { id: 'category', label: 'Category', priority: 'high', width: 210, render: (r: Row) => catTag(r.category) },
          {
            id: 'with', label: 'Settlement With', priority: 'high', minWidth: 230,
            render: (r: Row) => (
              <span className="ca-inline">
                <a className="ca-link" href={r.category === 'shipper' ? `${LEDGER}/${r.partyRef}` : `${CARRIER_LEDGER}/${r.partyRef}`}>{r.party}</a>
                {r.partyKind ? kindTag(r.partyKind) : null}
              </span>
            ),
          },
          { id: 'date', label: 'Received/Paid On', priority: 'high', width: 150, render: (r: Row) => <span className="type-table-cell">{dmy(r.date)}</span> },
          { id: 'amount', label: 'Amount (PKR)', align: 'right', priority: 'high', render: (r: Row) => <span className="type-table-cell">{r.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span> },
          { id: 'method', label: 'Payment Type', priority: 'medium', minWidth: 170, render: (r: Row) => <span className="ca-inline">{r.bank ? <span title={r.bank}><L.BankLogo bank={r.bank} size={20} /></span> : null}<span className="type-table-cell">{r.method}{r.method === 'Cheque' && r.reference ? ` · ${r.reference}` : ''}</span></span> },
          { id: 'attachment', label: 'Receipts', priority: 'medium', width: 110, render: (r: Row) => (r.attachment ? <span className="ca-inline ca-attach" title={r.attachment.name}><L.Icon name="attach_file" /> 1 file</span> : <span className="ca-muted">—</span>) },
          {
            id: 'act', label: '', sticky: 'end', width: 64, locked: true,
            render: (r: Row) => <L.RowActionsButton actions={[{ id: 'edit', label: 'Edit', icon: 'edit' }, { id: 'ledger', label: r.category === 'shipper' ? 'Open Shipper\'s Ledger' : 'Open Carrier Ledger', icon: 'receipt_long' }]}
              onAction={(a: string) => nav(a === 'edit' ? `${SETTLEMENTS}/${r.id}/edit` : r.category === 'shipper' ? `${LEDGER}/${r.partyRef}` : `${CARRIER_LEDGER}/${r.partyRef}`)} />,
          },
        ],
      }}
      empty={{ icon: 'account_balance', title: 'No settlements yet', description: 'Record a payment received from a shipper or made to a carrier.', actionLabel: 'Add Settlement', onAction: () => nav(`${SETTLEMENTS}/new`) }}
    />
  );
}

/* ================= Add / Edit Settlement (FR-11-UC-01, UC-02) ================= */
interface V { category: string; kind: string; shipper: string; carrier: string; amount: number | null; method: string; cheque: string; bank: string; reference: string; date: string; how: string; notes: string; attachment: { name: string; size: number } | null }

export function SettlementForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const db = useDb();
  const nav = useNavigate();
  const pay = id ? db.payments.find((p) => p.id === id) : undefined;
  const cpay = id ? db.carrierPayments.find((p) => p.id === id) : undefined;
  const editing = !!id;
  const initial = (): V => {
    if (pay) return { category: 'shipper', kind: pay.shipperKind, shipper: shipperRef(pay.shipperKind, pay.shipperId), carrier: '', amount: pay.amount, method: payType(pay.method), cheque: payType(pay.method) === 'Cheque' ? pay.reference : '', bank: pay.bank, reference: payType(pay.method) === 'Cheque' ? '' : pay.reference, date: pay.date, how: pay.how || 'oldest', notes: pay.notes, attachment: pay.attachment || null };
    if (cpay) return { category: 'carrier', kind: '', shipper: '', carrier: cpay.companyId, amount: cpay.amount, method: payType(cpay.method), cheque: payType(cpay.method) === 'Cheque' ? cpay.reference : '', bank: cpay.bank, reference: payType(cpay.method) === 'Cheque' ? '' : cpay.reference, date: cpay.date, how: 'oldest', notes: cpay.notes, attachment: cpay.attachment || null };
    const ref = sp.get('shipper') || '';
    const p = parseRef(ref);
    const cat = sp.get('category') || (ref ? 'shipper' : sp.get('carrier') ? 'carrier' : '');
    return { category: cat, kind: p?.kind || '', shipper: p ? ref : '', carrier: sp.get('carrier') || '', amount: null, method: 'Bank Transfer', cheque: '', bank: '', reference: '', date: todayISO(), how: 'oldest', notes: '', attachment: null };
  };
  const [start] = useState(initial);
  const [v, setV] = useState<V>(start);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  if (editing && !pay && !cpay) return <NotFound module={TITLE} href={SETTLEMENTS} />;

  const cat = v.category as Category | '';
  const party = parseRef(v.shipper);
  // Changing the category or party clears party-specific values and refreshes the balance (rule 6).
  const setCat = (c: string) => setV((s) => ({ ...s, category: c, kind: '', shipper: '', carrier: '', how: 'oldest' }));
  const setKind = (k: string) => setV((s) => ({ ...s, kind: k, shipper: '', how: 'oldest' }));
  const setShipper = (r: string) => setV((s) => ({ ...s, shipper: r, how: 'oldest' }));
  const setCarrier = (c: string) => setV((s) => ({ ...s, carrier: c }));

  const shipperOpts = v.kind === 'NLC' ? db.shippers.filter((s) => s.status === 'active' || shipperRef('NLC', s.id) === v.shipper).map((s) => ({ value: shipperRef('NLC', s.id), label: s.name }))
    : v.kind === 'LC' ? db.lcShippers.map((s) => ({ value: shipperRef('LC', s.id), label: s.name })) : [];
  const carrierOpts = outsourced(db).filter((c) => c.status === 'active' || c.id === v.carrier).map((c) => ({ value: c.id, label: `${c.name} · ${carrierCode(db, c.id)}` }));

  // Balance Amount (PKR): latest balance of the selected party.
  const sb = party ? shipperBalance(db, party.kind, party.id) : null;
  const cb = v.carrier ? carrierBalance(db, v.carrier) : null;
  const balanceText = cat === 'shipper' && sb ? (sb.net > 0 ? `${money(sb.net)} receivable` : sb.net < 0 ? `${money(-sb.net)} advance` : 'Settled · nothing outstanding')
    : cat === 'carrier' && cb ? (cb.payable > 0 ? `${money(cb.payable)} payable` : cb.advance > 0 ? `${money(cb.advance)} advance paid` : 'Settled · nothing payable')
    : '';
  const balanceHint = cat === 'shipper' && sb ? `Outstanding ${money(sb.outstanding)} · Advance ${money(sb.advance)}` : cat === 'carrier' && cb ? `Expense ${money(cb.expense)} · Paid ${money(cb.paid)}` : 'Shown when a party is selected';

  const isCheque = v.method === 'Cheque';
  const isCash = v.method === 'Cash';
  const receive = cat === 'shipper';
  const errs: Record<string, string> = {
    category: !cat ? 'Select the settlement category' : cat === 'ff' ? 'Freight Forwarder settlements are managed separately and can’t be recorded here yet' : '',
    kind: receive && !v.kind ? 'Select the shipper type' : '',
    shipper: receive && v.kind && !v.shipper ? 'Select the shipper' : '',
    carrier: cat === 'carrier' && !v.carrier ? 'Select the carrier service provider' : '',
    amount: !(v.amount && v.amount > 0) ? 'Enter an amount greater than zero' : '',
    method: !v.method ? 'Select the payment type' : '',
    cheque: isCheque && !v.cheque.trim() ? 'Enter the cheque number' : '',
    bank: !isCash && !v.bank ? (receive ? 'Select the bank the payment came into' : 'Select the bank the payment was made from') : '',
    reference: !isCash && !isCheque && !v.reference.trim() ? 'Enter the transaction reference' : '',
    date: !v.date ? (receive ? 'Select the received date' : 'Select the payment date') : v.date > todayISO() ? 'The date can’t be in the future' : '',
  };
  const e = (k: string) => (tried ? errs[k] : '');

  // Live preview: how a receipt is applied, or what a carrier payment does to the payable.
  const unpaid = party ? unpaidOrders(editing && pay ? { ...db, payments: db.payments.filter((x) => x.id !== pay.id) } : db, party.kind, party.id) : [];
  const split = receive && party && v.amount && v.amount > 0 ? allocate(editing && pay ? { ...db, payments: db.payments.filter((x) => x.id !== pay.id) } : db, party.kind, party.id, v.amount, v.how) : null;
  // Payable before this payment (on edit, the payment being edited is taken out first).
  const carrierPayable = cb ? Math.max(round2(cb.balance + (cpay?.amount || 0)), 0) : 0;

  const save = () => {
    setTried(true);
    const first = Object.keys(errs).find((k) => errs[k]);
    if (first) { document.getElementById('f-' + first)?.querySelector<HTMLElement>('input,select,button')?.focus(); return; }
    setSaving(true);
    setTimeout(() => {
      // Rule 5: the balance is re-checked at submit; allocation uses the latest figures.
      const input = { date: v.date, amount: v.amount!, method: v.method, bank: isCash ? '' : v.bank, reference: isCheque ? v.cheque.trim() : isCash ? '' : v.reference.trim(), notes: v.notes.trim(), attachment: v.attachment, how: v.how };
      const r = receive
        ? (pay ? editShipperSettlement(pay.id, input) : receiveFromShipper(party!.kind, party!.id, input))
        : (cpay ? editCarrierPayment(cpay.id, input) : payCarrier(v.carrier, input));
      setSaving(false);
      if (!r) return;
      const db2 = getDb();
      const name = receive ? shipperView(db2, party!.kind, party!.id)?.name : db2.companies.find((c) => c.id === v.carrier)?.name;
      toast.success(editing ? `Settlement updated · ${r.receiptNo}` : `Settlement added · ${r.receiptNo}`,
        `${money(v.amount)} ${receive ? 'from' : 'to'} ${name}${r.advance > 0 ? ` · ${money(r.advance)} ${receive ? 'kept as advance' : 'as advance paid'}` : ''}`);
      nav(SETTLEMENTS);
    }, 600);
  };

  const dateLabel = receive ? 'Received Date' : 'Payment Date';
  return (
    <FormPage
      title={editing ? `Edit Settlement · ${pay?.receiptNo || cpay?.receiptNo}` : 'Add Settlement'}
      status={<NewTag features={['settlements']} />}
      crumbs={[HOME, { label: TITLE, href: SETTLEMENTS }, { label: editing ? 'Edit Settlement' : 'Add Settlement' }]}
      backTo={SETTLEMENTS}
      dirty={JSON.stringify(v) !== JSON.stringify(start)}
      saving={saving}
      onSave={save}
    >
      <L.FormSection icon="sec-bank" title="Settlement Details">
        <Grid>
          <div className="ca-field" id="f-category">
            <L.Field label="Settlement Category" required error={e('category')} hint={cat === 'ff' ? 'Listed for reference. Freight forwarder settlements are managed separately.' : editing ? 'The category and party can’t change after saving.' : undefined}>
              <L.SelectInput value={v.category} disabled={editing} options={(Object.keys(CATEGORY_LABEL) as Category[]).map((k) => ({ value: k, label: CATEGORY_LABEL[k] }))} onChange={setCat} />
            </L.Field>
          </div>
          {receive ? (
            <>
              <div className="ca-field" id="f-kind">
                <L.Field label="Shipper Type" required error={e('kind')}>
                  <L.SelectInput value={v.kind} disabled={editing} options={[{ value: 'NLC', label: 'My Shippers (NLC)' }, { value: 'LC', label: 'Levotrade Shippers (LC)' }]} onChange={setKind} />
                </L.Field>
              </div>
              <div className="ca-field" id="f-shipper">
                <L.Field label="Shipper" required error={e('shipper')}>
                  <L.SelectInput value={v.shipper} disabled={editing || !v.kind} placeholder={v.kind ? 'Select' : 'Select the shipper type first'} options={shipperOpts} onChange={setShipper} />
                </L.Field>
              </div>
            </>
          ) : cat === 'carrier' ? (
            <>
              <div className="ca-field" id="f-carrier">
                <L.Field label="Carrier Service Provider" required error={e('carrier')} hint="Outsourced providers only; owned providers aren’t listed.">
                  <L.SelectInput value={v.carrier} disabled={editing} options={carrierOpts} onChange={setCarrier} />
                </L.Field>
              </div>
            </>
          ) : cat === 'ff' ? (
            <div className="ca-field" id="f-ff"><L.Field label="Freight Forwarder"><L.SelectInput value="" disabled placeholder="Managed separately" options={[]} /></L.Field></div>
          ) : null}
          {cat !== 'ff' ? (
            <div className="ca-field" id="f-balance">
              <L.Field label="Balance Amount (PKR)" hint={balanceHint} prefilled>
                <L.TextInput className="ca-locked" icon="lock" value={balanceText} placeholder="—" readOnly disabled />
              </L.Field>
            </div>
          ) : null}
        </Grid>
      </L.FormSection>

      {cat && cat !== 'ff' ? (
        <L.FormSection icon="sec-payments" title="Payment Details">
          <Grid>
            <div className="ca-field" id="f-amount"><L.Field label="Amount (PKR)" required error={e('amount')}><L.AmountInput prefix="PKR" value={v.amount} onChange={(x: number | null) => setV({ ...v, amount: x === null ? null : Math.max(0, x) })} /></L.Field></div>
            <div className="ca-field" id="f-method"><L.Field label="Payment Type" required error={e('method')}><L.SelectInput value={v.method} options={PAYMENT_TYPES} onChange={(x: string) => setV({ ...v, method: x })} /></L.Field></div>
            <div className="ca-field" id="f-date"><L.Field label={dateLabel} required error={e('date')}><L.DatePicker value={v.date} onChange={(x: string) => setV({ ...v, date: x || '' })} /></L.Field></div>
            {isCheque ? <div className="ca-field" id="f-cheque"><L.Field label="Cheque No." required error={e('cheque')}><L.TextInput value={v.cheque} onChange={(x: string) => setV({ ...v, cheque: x })} /></L.Field></div> : null}
            {!isCash ? <div className="ca-field" id="f-bank"><L.Field label={receive ? 'Received in Bank' : 'Paid from Bank'} required error={e('bank')}><L.BankSelect value={v.bank} onChange={(x: string) => setV({ ...v, bank: x })} /></L.Field></div> : null}
            {!isCash && !isCheque ? <div className="ca-field" id="f-reference"><L.Field label="Transaction Reference" required error={e('reference')}><L.TextInput value={v.reference} onChange={(x: string) => setV({ ...v, reference: x })} /></L.Field></div> : null}
            {receive && !editing ? (
              <div className="ca-field" id="f-how">
                <L.Field label="Apply to" required hint="Anything left over is kept as an advance">
                  <L.SelectInput value={v.how} onChange={(x: string) => setV({ ...v, how: x })}
                    options={[
                      { value: 'oldest', label: 'Oldest invoices first' },
                      ...unpaid.map((o) => ({ value: o.orderId, label: `${o.code} · ${money(o.outstanding)} outstanding` })),
                      { value: 'advance', label: 'Keep as advance (don’t apply)' },
                    ]} />
                </L.Field>
              </div>
            ) : null}
            <div className="ca-field" id="f-notes"><L.Field label="Notes" qualifier="(optional)"><L.TextInput value={v.notes} onChange={(x: string) => setV({ ...v, notes: x })} /></L.Field></div>
            <div className="ca-field" id="f-attachment"><L.Field label="Attachment" qualifier="(optional)" hint="Receipt, cheque copy or bank slip · PDF or image"><FileSlot id="f-attachment-input" value={v.attachment} onChange={(f) => setV({ ...v, attachment: f })} /></L.Field></div>
          </Grid>
          {split && (split.allocations.length || split.advance > 0) ? (
            <div className="ca-settle-preview">
              <L.SectionTotals items={[
                ...split.allocations.map((a) => ({ label: `Applied to ${db.orders.find((o) => o.id === a.orderId)?.orderId || ''}`, value: money(a.amount) })),
                ...(split.advance > 0 ? [{ label: 'Kept as Advance', value: money(split.advance) }] : []),
                { label: 'Settlement Amount', value: money(v.amount) },
              ]} />
            </div>
          ) : null}
          {cat === 'carrier' && cb && v.amount && v.amount > 0 ? (
            <div className="ca-settle-preview">
              <L.SectionTotals items={[
                { label: 'Outstanding Payable', value: money(carrierPayable) },
                { label: 'Reduces Payable By', value: money(Math.min(v.amount, carrierPayable)) },
                ...(v.amount > carrierPayable ? [{ label: 'Recorded as Advance Paid', value: money(round2(v.amount - carrierPayable)) }] : []),
                { label: 'Settlement Amount', value: money(v.amount) },
              ]} />
            </div>
          ) : null}
        </L.FormSection>
      ) : null}
    </FormPage>
  );
}
