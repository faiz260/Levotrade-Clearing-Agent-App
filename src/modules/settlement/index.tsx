import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { L, toast } from '../../ds';
import { Shell } from '../../app/Shell';
import { getDb, useDb } from '../../store/db';
import { PAYMENT_METHODS } from '../../store/billingRef';
import { ActivityPage, ExportButton, HOME, ListPage, ModalForm } from '../../engine/pages';
import { PrintablePdf } from '../../engine/print';
import { fmtDate, todayISO } from '../../lib/format';
import { NotFound } from '../common';
import { parseRef, shipperRef, shipperView } from '../orders/logic';
import { kindTag } from '../orders/lists';
import { BILLINGS, LEDGER, allocate, recordPayment, unpaidOrders } from '../billing/actions';
import { money, payStatus, round2, shipperBalance } from '../billing/calc';
import { masterInvoicePage } from '../billing/invoices';

const CRUMB = { label: 'Settlement Management' };
const whole = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;

/* ================= Shipper Ledger list ================= */
export function LedgerList() {
  const db = useDb();
  const nav = useNavigate();
  const shippers = [
    ...db.shippers.map((s) => ({ kind: 'NLC' as const, id: s.id })),
    ...db.lcShippers.map((s) => ({ kind: 'LC' as const, id: s.id })),
  ];
  const rows = shippers.map(({ kind, id }) => {
    const v = shipperView(db, kind, id)!;
    const b = shipperBalance(db, kind, id);
    return { id: shipperRef(kind, id), name: v.name, code: v.code, kind, outstanding: b.outstanding, advance: b.advance, unpaid: b.unpaid, billed: b.billed, due: b.outstanding > 0 ? 'yes' : 'no', lastSettled: b.lastSettled || '', lastPayment: b.lastPayment || '', active: b.billed > 0 || b.received > 0 };
  }).sort((a, b) => b.outstanding - a.outstanding || Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  type Row = (typeof rows)[number];
  const month = todayISO().slice(0, 7);
  const billedMonth = db.ledger.filter((e) => e.kind !== 'payment' && e.date.slice(0, 7) === month).reduce((s, e) => s + e.debit - e.credit, 0);
  const receivedMonth = db.payments.filter((p) => p.date.slice(0, 7) === month).reduce((s, p) => s + p.amount, 0);
  const stats = [
    { id: 'rec', icon: 'stat-money', label: 'Total receivables', value: whole(rows.reduce((s, r) => s + r.outstanding, 0)) },
    { id: 'adv', icon: 'account_balance', label: 'Total advances', value: whole(rows.reduce((s, r) => s + r.advance, 0)) },
    { id: 'bm', icon: 'receipt_long', label: 'Billed this month', value: whole(round2(billedMonth)) },
    { id: 'rm', icon: 'check_circle', label: 'Received this month', value: whole(receivedMonth) },
  ];
  return (
    <ListPage
      title="Shipper Ledger"
      crumbs={[HOME, CRUMB, { label: 'Shipper Ledger' }]}
      loadingKey="shipper-ledger"
      activityHref={`${LEDGER}/activity`}
      stats={stats}
      actions={[
        <ExportButton key="ex" fileName="shipper-ledger" headers={['Shipper name', 'Shipper type', 'Outstanding (PKR)', 'Advance (PKR)', 'Unpaid orders', 'Last settled', 'Last payment on']}
          rows={() => rows.map((r) => [r.name, r.kind, r.outstanding, r.advance, r.unpaid, r.lastSettled ? fmtDate(r.lastSettled) : '', r.lastPayment ? fmtDate(r.lastPayment) : ''])} />,
      ]}
      table={{
        rows,
        searchPlaceholder: 'Search shipper',
        filters: [
          { id: 'kind', label: 'Shipper type', options: [{ value: 'NLC', label: 'My Shippers (NLC)' }, { value: 'LC', label: 'Levotrade Shippers (LC)' }] },
          { id: 'due', label: 'Balance', options: [{ value: 'yes', label: 'With outstanding' }, { value: 'no', label: 'Nothing outstanding' }] },
        ],
        columns: [
          { id: 'name', label: 'Shipper name', type: 'link', priority: 'high', sticky: 'start', minWidth: 240, locked: true, href: (r: Row) => `${LEDGER}/${r.id}` },
          { id: 'kind', label: 'Shipper type', priority: 'high', render: (r: Row) => kindTag(r.kind) },
          { id: 'outstanding', label: 'Outstanding', align: 'right', priority: 'high', render: (r: Row) => <span className="type-table-cell">{whole(r.outstanding)}</span> },
          { id: 'unpaid', label: 'Unpaid orders', type: 'number', align: 'right', priority: 'medium' },
          { id: 'lastSettled', label: 'Last settled', priority: 'medium', render: (r: Row) => (r.lastSettled ? <span className="type-table-cell">{fmtDate(r.lastSettled)}</span> : <span className="ca-muted">—</span>) },
          { id: 'lastPayment', label: 'Last payment on', priority: 'medium', render: (r: Row) => (r.lastPayment ? <span className="type-table-cell">{fmtDate(r.lastPayment)}</span> : <span className="ca-muted">—</span>) },
          {
            id: 'act', label: '', sticky: 'end', width: 64, locked: true,
            render: (r: Row) => (
              <L.RowActionsButton
                actions={[
                  { id: 'view', label: 'View ledger', icon: 'visibility' },
                  { id: 'pay', label: 'Record Payment', icon: 'payments' },
                  { id: 'master', label: 'Master Invoice', icon: 'picture_as_pdf', disabled: r.outstanding <= 0, disabledReason: 'Nothing is outstanding' },
                ]}
                onAction={(id: string) => nav(`${LEDGER}/${r.id}${id === 'pay' ? '?pay=1' : id === 'master' ? '?master=1' : ''}`)}
              />
            ),
          },
        ],
      }}
      empty={{ icon: 'account_balance', title: 'No shippers yet', description: 'Add a shipper to start billing and recording payments.' }}
    />
  );
}

/* ================= Shipper ledger page ================= */
export function ShipperLedger() {
  const { ref } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [pay, setPay] = useState(sp.get('pay') === '1');
  const [master, setMaster] = useState(sp.get('master') === '1');
  const parsed = parseRef(ref || '');
  const s = parsed ? shipperView(db, parsed.kind, parsed.id) : null;
  if (!parsed || !s) return <NotFound module="Shipper Ledger" href={LEDGER} />;
  const b = shipperBalance(db, parsed.kind, parsed.id);
  const tab = sp.get('tab') || 'orders';

  const orderRows = b.orders.map((x) => {
    const o = db.orders.find((r) => r.id === x.orderId)!;
    const inv = db.billings.find((r) => r.orderId === x.orderId)?.invoices.filter((i) => i.status === 'current') || [];
    return { id: x.orderId, orderId: o.orderId, invoices: inv.map((i) => i.number), invoiceText: inv.map((i) => i.number).join(' '), date: inv.map((i) => i.issuedAt).sort()[0] || '', billed: x.billed, received: x.received, outstanding: x.outstanding, pay: payStatus(x) };
  }).sort((a, c) => c.date.localeCompare(a.date));
  type OR = (typeof orderRows)[number];

  let run = 0;
  const ledgerRows = [...b.entries].sort((a, c) => a.date.localeCompare(c.date)).map((e) => {
    run = round2(run + e.debit - e.credit);
    const o = e.orderId ? db.orders.find((r) => r.id === e.orderId) : null;
    return { id: e.id, date: e.date, ref: e.ref, kind: e.kind, description: e.description, order: o?.orderId || '', debit: e.debit, credit: e.credit, balance: run };
  }).reverse();
  type LR = (typeof ledgerRows)[number];
  const kindBadge = (k: string) => (k === 'invoice' ? { status: 'active', label: 'Invoice', tone: 'info' } : k === 'adjustment' ? { status: 'pending', label: 'Adjustment', tone: 'warning' } : { status: 'paid', label: 'Payment' });

  const payRows = b.payments.map((p) => ({
    id: p.id, receiptNo: p.receiptNo, date: p.date, amount: p.amount, method: p.method, bank: p.bank, reference: p.reference,
    applied: p.allocations.map((a) => `${db.orders.find((o) => o.id === a.orderId)?.orderId} · ${money(a.amount)}`),
    advance: round2(p.amount - p.allocations.reduce((t, a) => t + a.amount, 0)), by: p.createdBy, at: p.createdAt,
  })).sort((a, c) => c.date.localeCompare(a.date));
  type PR = (typeof payRows)[number];

  const net = round2(b.outstanding - b.advance);
  const tabs = [
    {
      id: 'orders', label: 'Orders', count: orderRows.length,
      content: (
        <L.DataTableCard selectable={false} pageSize={10} rows={orderRows} searchPlaceholder="Search order ID or invoice no."
          tabs={[
            { id: 'all', label: 'All', count: orderRows.length },
            { id: 'due', label: 'Outstanding', count: orderRows.filter((r) => r.outstanding > 0).length, filter: (r: OR) => r.outstanding > 0 },
            { id: 'paid', label: 'Paid', count: orderRows.filter((r) => r.outstanding <= 0).length, filter: (r: OR) => r.outstanding <= 0 },
          ]}
          columns={[
            { id: 'orderId', label: 'Order ID', type: 'link', priority: 'high', width: 200, href: (r: OR) => `${BILLINGS}/${r.id}?tab=invoices` },
            { id: 'invoices', label: 'Invoice no(s)', priority: 'high', width: 200, render: (r: OR) => <L.TagList items={r.invoices.map((x) => ({ label: x }))} max={2} /> },
            { id: 'date', label: 'Invoiced', priority: 'medium', render: (r: OR) => <span className="type-table-cell">{fmtDate(r.date)}</span> },
            { id: 'billed', label: 'Billed', align: 'right', priority: 'high', render: (r: OR) => <span className="type-table-cell">{money(r.billed)}</span> },
            { id: 'received', label: 'Received', align: 'right', priority: 'medium', render: (r: OR) => <span className="type-table-cell">{money(r.received)}</span> },
            { id: 'outstanding', label: 'Outstanding', align: 'right', priority: 'high', render: (r: OR) => <span className="type-table-cell">{money(r.outstanding)}</span> },
            { id: 'pay', label: 'Payment', priority: 'high', width: 130, render: (r: OR) => <L.StatusBadge {...r.pay} /> },
          ]}
          empty={<L.EmptyState icon="receipt_long" title="No billed orders yet" description="Orders appear here once their billing is submitted." />}
        />
      ),
    },
    {
      id: 'ledger', label: 'Ledger', count: ledgerRows.length,
      content: (
        <L.DataTableCard selectable={false} pageSize={10} rows={ledgerRows} searchPlaceholder="Search reference or order ID"
          filters={[{ id: 'kind', label: 'Entry type', options: [{ value: 'invoice', label: 'Invoice' }, { value: 'adjustment', label: 'Adjustment' }, { value: 'payment', label: 'Payment' }] }, { id: 'date', label: 'Date (from – to)', type: 'daterange', icon: 'calendar' }]}
          columns={[
            { id: 'date', label: 'Date', priority: 'high', width: 120, render: (r: LR) => <span className="type-table-cell">{fmtDate(r.date)}</span> },
            { id: 'ref', label: 'Reference', priority: 'high', width: 150, render: (r: LR) => <span className="type-table-cell">{r.ref}</span> },
            { id: 'kind', label: 'Type', priority: 'medium', width: 130, render: (r: LR) => <L.StatusBadge {...kindBadge(r.kind)} /> },
            { id: 'description', label: 'Description', priority: 'low', minWidth: 200, render: (r: LR) => <span className="type-table-cell">{r.description}{r.order ? <><br /><span className="ca-muted">{r.order}</span></> : null}</span> },
            { id: 'debit', label: 'Debit', align: 'right', priority: 'high', render: (r: LR) => (r.debit ? <span className="type-table-cell">{money(r.debit)}</span> : <span className="ca-muted">—</span>) },
            { id: 'credit', label: 'Credit', align: 'right', priority: 'high', render: (r: LR) => (r.credit ? <span className="type-table-cell">{money(r.credit)}</span> : <span className="ca-muted">—</span>) },
            { id: 'balance', label: 'Balance', align: 'right', priority: 'high', render: (r: LR) => <span className="type-table-cell ca-strong">{money(r.balance)}</span> },
          ]}
          empty={<L.EmptyState icon="account_balance" title="No ledger entries yet" description="Invoices, adjustments and payments are posted here." />}
        />
      ),
    },
    {
      id: 'payments', label: 'Payments', count: payRows.length,
      actions: [{ icon: 'add', label: 'Record Payment', onClick: () => setPay(true) }],
      content: (
        <L.DataTableCard selectable={false} pageSize={10} rows={payRows} searchPlaceholder="Search receipt no. or reference"
          columns={[
            { id: 'receiptNo', label: 'Receipt no.', priority: 'high', width: 150, render: (r: PR) => <span className="type-table-cell">{r.receiptNo}</span> },
            { id: 'date', label: 'Received on', priority: 'high', render: (r: PR) => <span className="type-table-cell">{fmtDate(r.date)}</span> },
            { id: 'amount', label: 'Amount', align: 'right', priority: 'high', render: (r: PR) => <span className="type-table-cell">{money(r.amount)}</span> },
            { id: 'method', label: 'Method', priority: 'medium', render: (r: PR) => <span className="ca-inline">{r.bank ? <L.BankName bank={r.bank} /> : null}<span className="type-table-cell">{r.method}</span></span> },
            { id: 'reference', label: 'Reference', priority: 'low' },
            { id: 'applied', label: 'Applied to', priority: 'medium', minWidth: 240, render: (r: PR) => (r.applied.length || r.advance > 0 ? <L.TagList items={[...r.applied.map((x) => ({ label: x })), ...(r.advance > 0 ? [{ label: `Advance · ${money(r.advance)}`, color: 'orange' }] : [])]} max={2} /> : <span className="ca-muted">—</span>) },
          ]}
          empty={<L.EmptyState icon="payments" title="No payments yet" description="Record a payment when the shipper pays." action={{ label: 'Record Payment', icon: 'add', variant: 'primary', onClick: () => setPay(true) }} />}
        />
      ),
    },
  ];
  return (
    <Shell width="detail">
      <L.PageHeader
        variant="detail"
        breadcrumb={[HOME, CRUMB, { label: 'Shipper Ledger', href: LEDGER }, { label: s.name }]}
        title={s.name}
        status={kindTag(s.kind)}
        onBack={() => nav(LEDGER)}
        backLabel="Back to Shipper Ledger"
        actions={[
          <L.Button key="ac" icon="history" label="Activity" onClick={() => nav(`${LEDGER}/${ref}/activity`)} />,
          <L.Button key="mi" icon="picture_as_pdf" label="Master Invoice" disabled={b.outstanding <= 0} disabledReason="Nothing is outstanding for this shipper" onClick={() => setMaster(true)} />,
          <L.Button key="pay" variant="primary" icon="add" label="Record Payment" onClick={() => setPay(true)} />,
        ]}
      />
      <L.DetailsCard title="Balance summary" icon="account_balance" columns={4} items={[
        { label: 'Total billed', value: money(b.billed) },
        { label: 'Total received', value: money(b.received) },
        { label: 'Outstanding', value: <span className="ca-strong">{money(b.outstanding)}</span> },
        { label: 'Advance held', value: money(b.advance) },
        { label: 'Net balance', value: net < 0 ? `${money(-net)} in credit` : money(net) },
        { label: 'Unpaid orders', value: String(b.unpaid) },
        { label: 'Last payment on', value: b.lastPayment ? fmtDate(b.lastPayment) : undefined },
        { label: 'Last settled', value: b.lastSettled ? fmtDate(b.lastSettled) : undefined },
      ]} />
      <L.DetailTabs tabs={tabs} value={tab} onChange={(id: string) => setSp((x) => { x.set('tab', id); return x; }, { replace: true })} />
      <RecordPayment open={pay} kind={parsed.kind} id={parsed.id} name={s.name} onClose={() => setPay(false)} />
      {master && b.outstanding > 0 ? (
        <PrintablePdf
          fileName={`MASTER_INVOICE-${s.code.toUpperCase()}-${todayISO()}.pdf`}
          title="Master Invoice"
          generating={{ title: 'Generating master invoice…', text: `${s.name} · ${b.unpaid} order${b.unpaid === 1 ? '' : 's'} outstanding` }}
          pages={[masterInvoicePage(getDb(), parsed.kind, parsed.id)]}
          onClose={() => setMaster(false)}
        />
      ) : null}
    </Shell>
  );
}

/* ================= Record Payment ================= */
function RecordPayment({ open, kind, id, name, onClose }: { open: boolean; kind: 'LC' | 'NLC'; id: string; name: string; onClose: () => void }) {
  const db = useDb();
  const blank = { date: todayISO(), amount: null as number | null, method: PAYMENT_METHODS[0], bank: '', reference: '', notes: '', how: 'oldest' };
  const [v, setV] = useState(blank);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setV(blank); setTried(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const unpaid = unpaidOrders(db, kind, id);
  const outstanding = round2(unpaid.reduce((s, o) => s + o.outstanding, 0));
  const needsBank = v.method !== 'Cash';
  const errs: Record<string, string> = {
    date: !v.date ? 'Select the date the payment was received' : v.date > todayISO() ? 'The payment date can’t be in the future' : '',
    amount: !(v.amount && v.amount > 0) ? 'Enter an amount greater than zero' : '',
    bank: needsBank && !v.bank ? 'Select the bank the payment came into' : '',
    reference: needsBank && !v.reference.trim() ? 'Enter the transaction or cheque reference' : '',
  };
  const split = v.amount && v.amount > 0 ? allocate(db, kind, id, v.amount, v.how) : null;
  const save = () => {
    setTried(true);
    const first = Object.keys(errs).find((k) => errs[k]);
    if (first) { document.getElementById('f-' + first)?.querySelector<HTMLElement>('input,button')?.focus(); return; }
    setSaving(true);
    setTimeout(() => {
      const r = recordPayment(kind, id, { date: v.date, amount: v.amount!, method: v.method, bank: needsBank ? v.bank : '', reference: v.reference.trim(), notes: v.notes.trim(), how: v.how });
      setSaving(false);
      onClose();
      toast.success(`Payment recorded · ${r.receiptNo}`, `${money(v.amount)} from ${name}${r.advance > 0 ? ` · ${money(r.advance)} kept as advance` : ''}`);
    }, 600);
  };
  const e = (k: string) => (tried ? errs[k] : '');
  return (
    <ModalForm open={open} size="md" title="Record Payment" description={`${name} · ${money(outstanding)} outstanding across ${unpaid.length} order${unpaid.length === 1 ? '' : 's'}`}
      dirty={JSON.stringify(v) !== JSON.stringify(blank)} saving={saving} onClose={onClose} onSave={save}>
      <div className="ca-modal-grid">
        <div className="ca-field" id="f-date"><L.Field label="Received on" required error={e('date')}><L.DatePicker value={v.date} onChange={(x: string) => setV({ ...v, date: x || '' })} /></L.Field></div>
        <div className="ca-field" id="f-amount"><L.Field label="Amount" required error={e('amount')}><L.AmountInput prefix="PKR" value={v.amount} onChange={(x: number | null) => setV({ ...v, amount: x })} /></L.Field></div>
        <div className="ca-field" id="f-method"><L.Field label="Payment method" required><L.SelectInput value={v.method} options={PAYMENT_METHODS} onChange={(x: string) => setV({ ...v, method: x })} /></L.Field></div>
        {needsBank ? <div className="ca-field" id="f-bank"><L.Field label="Received in bank" required error={e('bank')}><L.BankSelect value={v.bank} onChange={(x: string) => setV({ ...v, bank: x })} /></L.Field></div> : <div />}
        {needsBank ? <div className="ca-field ca-field--span2" id="f-reference"><L.Field label={v.method === 'Cheque' ? 'Cheque number' : 'Transaction reference'} required error={e('reference')}><L.TextInput value={v.reference} onChange={(x: string) => setV({ ...v, reference: x })} /></L.Field></div> : null}
        <div className="ca-field ca-field--span2" id="f-how">
          <L.Field label="Apply to" required hint="Anything left over is kept as an advance">
            <L.SelectInput value={v.how} onChange={(x: string) => setV({ ...v, how: x })}
              options={[
                { value: 'oldest', label: 'Oldest invoices first' },
                ...unpaid.map((o) => ({ value: o.orderId, label: `${o.code} · ${money(o.outstanding)} outstanding` })),
                { value: 'advance', label: 'Keep as advance (don’t apply)' },
              ]} />
          </L.Field>
        </div>
        {split ? (
          <div className="ca-field--span2">
            <L.SectionTotals items={[
              ...split.allocations.map((a) => ({ label: db.orders.find((o) => o.id === a.orderId)?.orderId || '', value: money(a.amount) })),
              ...(split.advance > 0 ? [{ label: 'Kept as advance', value: money(split.advance) }] : []),
              { label: 'Payment', value: money(v.amount) },
            ]} />
          </div>
        ) : null}
        <div className="ca-field ca-field--span2"><L.Field label="Notes"><L.TextArea rows={2} value={v.notes} onChange={(x: string) => setV({ ...v, notes: x })} /></L.Field></div>
      </div>
    </ModalForm>
  );
}

export function LedgerActivity() {
  const { ref } = useParams();
  const db = useDb();
  const parsed = parseRef(ref || '');
  const s = parsed ? shipperView(db, parsed.kind, parsed.id) : null;
  if (!parsed || !s) return <NotFound module="Shipper Ledger" href={LEDGER} />;
  return <ActivityPage title="Activity" crumbs={[HOME, CRUMB, { label: 'Shipper Ledger', href: LEDGER }, { label: s.name, href: `${LEDGER}/${ref}` }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'settlement' && a.recordId === ref)} />;
}
export function LedgersActivity() {
  const db = useDb();
  const name = (r: string) => { const p = parseRef(r); return p ? shipperView(db, p.kind, p.id)?.name : ''; };
  return <ActivityPage title="Activity" crumbs={[HOME, CRUMB, { label: 'Shipper Ledger', href: LEDGER }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'settlement').map((a) => ({ ...a, text: `${a.text} · ${name(a.recordId)}` }))} />;
}

export const settlementRoutes = [
  { path: LEDGER, element: <LedgerList /> },
  { path: `${LEDGER}/activity`, element: <LedgersActivity /> },
  { path: `${LEDGER}/:ref`, element: <ShipperLedger /> },
  { path: `${LEDGER}/:ref/activity`, element: <LedgerActivity /> },
];
