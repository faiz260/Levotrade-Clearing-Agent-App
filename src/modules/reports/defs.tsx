import { L } from '../../ds';
import type { Billing, ChargeLine, DB, Order, ServiceKey, ShipperKind } from '../../store/types';
import { todayISO } from '../../lib/format';
import { billTo, isMoney, round2, shipperBalance } from '../billing/calc';
import { CONTAINER_STATUS, STATES, containerStatus, gdAgentDone, loadingLocationName, orderStatusBadge, orderStatusKey, parseRef, shipperRef, shipperView, stageOf, trackingDone } from '../orders/logic';
import { CATEGORY_LABEL, PAYMENT_TYPES, carrierCode, carrierTxns, dmy, isoDay, outsourced, payType, settlementRows } from '../settlement/calc';
import { kindTag } from '../orders/lists';
import { num2, pkr, type RCol, type ReportDef } from './engine';

/* ---------- shared helpers ---------- */
const SERVICE: Record<ServiceKey, string> = { ca: 'Clearing', ff: 'Freight' };
const shipperOpts = (db: DB) => [
  ...db.shippers.map((s) => ({ value: shipperRef('NLC', s.id), label: `${s.name} (NLC)` })),
  ...db.lcShippers.map((s) => ({ value: shipperRef('LC', s.id), label: `${s.name} (LC)` })),
];
const shipperName = (db: DB, kind: ShipperKind, id: string) => shipperView(db, kind, id)?.name || 'N/A';
const matchShipper = (f: string, kind: ShipperKind, id: string) => !f || f === shipperRef(kind, id);
const has = (hay: string | undefined | null, needle: string) => !needle || (hay || '').toLowerCase().includes(needle.trim().toLowerCase());
const inRange = (d: string | undefined | null, from: string, to: string) => { if (!d) return !from && !to; const x = isoDay(d); return (!from || x >= from) && (!to || x <= to); };
const current = (b: Billing) => b.invoices.filter((i) => i.status === 'current');
const firstSubmitted = (b: Billing) => b.invoices.map((i) => i.issuedAt).sort()[0] || b.submittedAt || '';
const lineVal = (l: ChargeLine, v: number, rate: number | null) => (l.currency === 'USD' ? v * (rate || 0) : v);
const billRef = (b: Billing, k: ServiceKey) => current(b).find((i) => i.kind === 'consolidated' || i.kind === k)?.number || '';
const ownedShare = (db: DB, o: Order) => {
  const owned = o.containers.filter((c) => db.companies.find((x) => x.id === c.companyId)?.owned);
  return { owned, share: o.containers.length ? owned.length / o.containers.length : 0 };
};
const uniq = (xs: (string | undefined)[]) => Array.from(new Set(xs.filter(Boolean) as string[]));
const money = (n: number) => `PKR ${num2(n)}`;
const negCls = (n: number) => (n < 0 ? 'type-table-cell ca-neg' : 'type-table-cell');

/* ================= UC01 Order Billing Difference ================= */
interface DiffLine { head: string; service: string; ref: string; actual: number; billed: number; diff: number }
interface DiffRow { id: string; orderId: string; date: string; shipper: string; submitted: string; invoices: string; actual: number; billed: number; diff: number; lines: DiffLine[] }
const diffCols: RCol<DiffLine>[] = [
  { id: 'head', label: 'Expense Head', get: (r) => r.head },
  { id: 'service', label: 'Service', get: (r) => r.service },
  { id: 'ref', label: 'Bill Reference', get: (r) => r.ref || 'N/A' },
  { id: 'actual', label: 'Actual Paid', num: true, get: (r) => r.actual },
  { id: 'billed', label: 'Billed to Shipper', num: true, get: (r) => r.billed },
  { id: 'diff', label: 'Difference', num: true, get: (r) => r.diff },
];
export const orderBillingDifference: ReportDef<DiffRow, DiffLine> = {
  id: 'difference', uc: 'FR-13-UC-01', slug: 'order-billing-difference', title: 'Order Billing Difference', icon: 'request_quote', isNew: 'difference',
  blurb: 'Actual Paid against Billed to Shipper for each order’s current submitted bill, with expense-head detail.',
  filters: [
    { id: 'from', label: 'Submission From', type: 'date' },
    { id: 'to', label: 'Submission To', type: 'date' },
    { id: 'shipper', label: 'Shipper', type: 'select', options: shipperOpts },
    { id: 'order', label: 'Order ID', type: 'text', placeholder: 'All orders' },
    { id: 'service', label: 'Service Section', type: 'select', options: () => [{ value: 'ca', label: 'Clearing Agent Services' }, { value: 'ff', label: 'Freight Forwarding Services' }] },
    { id: 'head', label: 'Expense Head', type: 'select', options: (db) => uniq(db.billings.filter((b) => b.status === 'submitted').flatMap((b) => b.lines.filter((l) => isMoney(l) && (l.actualPaid || billTo(l))).map((l) => l.head))).sort().map((h) => ({ value: h, label: h })) },
    { id: 'diffSign', label: 'Difference', type: 'select', options: () => [{ value: 'pos', label: 'Positive' }, { value: 'zero', label: 'Zero' }, { value: 'neg', label: 'Negative' }] },
  ],
  ranges: [['from', 'to']],
  rowId: (r) => r.id,
  defaultSort: { id: 'submitted', dir: 'desc' },
  cols: [
    { id: 'orderId', label: 'Order ID', minWidth: 190, get: (r) => r.orderId, render: (r) => <a className="ca-link" href={`/order-billings/${r.id}`}>{r.orderId}</a> },
    { id: 'shipper', label: 'Shipper', minWidth: 170, get: (r) => r.shipper },
    { id: 'submitted', label: 'First Submitted', width: 140, date: true, get: (r) => r.submitted, priority: 'medium' },
    { id: 'invoices', label: 'Current Invoice No(s).', minWidth: 170, get: (r) => r.invoices, priority: 'medium' },
    { id: 'actual', label: 'Actual Paid', num: true, get: (r) => r.actual },
    { id: 'billed', label: 'Billed to Shipper', num: true, get: (r) => r.billed },
    { id: 'diff', label: 'Difference', num: true, get: (r) => r.diff, render: (r) => <span className={negCls(r.diff)}>{num2(r.diff)}</span> },
  ],
  run(db, f) {
    const rows: DiffRow[] = [];
    db.billings.filter((b) => b.status === 'submitted').forEach((b) => {
      const o = db.orders.find((x) => x.id === b.orderId);
      if (!o || !matchShipper(f.shipper, o.shipperKind, o.shipperId) || !has(o.orderId, f.order)) return;
      const sub = firstSubmitted(b);
      if (!inRange(sub, f.from, f.to)) return;
      // Saved billing values and rate (the current submitted bill), not today's rate. Service charges and sales tax aren't expense heads.
      const lines: DiffLine[] = b.lines.filter((l) => isMoney(l) && (!f.service || l.service === f.service) && (!f.head || l.head === f.head))
        .map((l) => { const a = round2(lineVal(l, l.actualPaid || 0, b.exchangeRate)); const bl = round2(lineVal(l, billTo(l), b.exchangeRate)); return { head: l.head + (l.additional ? (l.expenseType === 'carrier' ? ' (additional · Carrier Service)' : ' (additional · N/A)') : '') + (l.currency === 'USD' ? ' (USD)' : ''), service: SERVICE[l.service], ref: billRef(b, l.service), actual: a, billed: bl, diff: round2(bl - a) }; })
        .filter((l) => l.actual || l.billed);
      if (!lines.length) return;
      const actual = round2(lines.reduce((s, l) => s + l.actual, 0));
      const billed = round2(lines.reduce((s, l) => s + l.billed, 0));
      const diff = round2(billed - actual);
      if (f.diffSign === 'pos' && !(diff > 0)) return;
      if (f.diffSign === 'zero' && diff !== 0) return;
      if (f.diffSign === 'neg' && !(diff < 0)) return;
      rows.push({ id: o.id, orderId: o.orderId, date: o.orderDate, shipper: shipperName(db, o.shipperKind, o.shipperId), submitted: sub, invoices: current(b).map((i) => i.number).join(', '), actual, billed, diff, lines });
    });
    const A = round2(rows.reduce((s, r) => s + r.actual, 0)), B = round2(rows.reduce((s, r) => s + r.billed, 0));
    return {
      rows,
      kpis: [
        { id: 'o', icon: 'assignment', label: 'Orders', value: rows.length },
        { id: 'a', icon: 'payments', label: 'Actual Paid', value: pkr(A) },
        { id: 'b', icon: 'receipt_long', label: 'Billed to Shipper', value: pkr(B) },
        { id: 'd', icon: 'stat-money', label: 'Difference', value: pkr(B - A) },
      ],
      totals: [{ label: 'Distinct orders', value: rows.length, int: true }, { label: 'Actual Paid', value: A }, { label: 'Billed to Shipper', value: B }, { label: 'Difference (Billed − Actual)', value: round2(B - A), strong: true }],
      detail: { title: (r) => `Order detail: ${r.orderId}`, key: (r) => r.orderId, cols: diffCols, rows: (r) => r.lines },
      note: 'Current submitted bill only, counted once per order whatever the invoice arrangement; drafts and replaced invoices are excluded. Amounts use the saved PKR values and billing exchange rate. Service charges, sales tax and Additional Entry charges or discounts are not expense heads and are excluded.',
    };
  },
};

/* ================= UC02 Owned Carrier Service ================= */
interface OwnedRow { id: string; orderId: string; shipper: string; date: string; provider: string; vehicles: string; containers: string; from: string; to: string; expense: number | null }
export const ownedCarrierService: ReportDef<OwnedRow> = {
  id: 'owned', uc: 'FR-13-UC-02', slug: 'owned-carrier-service', title: 'Owned Carrier Service', icon: 'local_shipping', isNew: 'ownedReport',
  blurb: 'Orders carried by your owned trucking providers, with vehicles, routes and actual carrier expense.',
  filters: [
    { id: 'from', label: 'Order Date From', type: 'date' },
    { id: 'to', label: 'Order Date To', type: 'date' },
    { id: 'provider', label: 'Owned Provider', type: 'select', options: (db) => db.companies.filter((c) => c.owned).map((c) => ({ value: c.id, label: c.name })) },
    { id: 'shipper', label: 'Shipper', type: 'select', options: shipperOpts },
    { id: 'order', label: 'Order ID', type: 'text', placeholder: 'All orders' },
    { id: 'vehicle', label: 'Vehicle Registration', type: 'text', placeholder: 'All vehicles' },
    { id: 'yard', label: 'Empty Yard', type: 'select', options: (db) => db.yards.map((y) => ({ value: y.id, label: y.title })) },
    { id: 'drop', label: 'Delivery Location', type: 'text', placeholder: 'All locations' },
  ],
  ranges: [['from', 'to']],
  rowId: (r) => r.id,
  defaultSort: { id: 'date', dir: 'desc' },
  cols: [
    { id: 'orderId', label: 'Order ID', minWidth: 190, get: (r) => r.orderId, render: (r) => <a className="ca-link" href={`/orders/${r.id}`}>{r.orderId}</a> },
    { id: 'shipper', label: 'Shipper', minWidth: 160, get: (r) => r.shipper },
    { id: 'date', label: 'Order Date', width: 120, date: true, get: (r) => r.date },
    { id: 'provider', label: 'Owned Provider', minWidth: 170, get: (r) => r.provider, priority: 'medium' },
    { id: 'vehicles', label: 'Carrier No.', minWidth: 130, get: (r) => r.vehicles },
    { id: 'containers', label: 'Containers', minWidth: 140, get: (r) => r.containers, priority: 'medium' },
    { id: 'from', label: 'Loading From', minWidth: 180, get: (r) => r.from, priority: 'low', render: (r) => <span className="type-table-cell ca-wrap">{r.from || 'Not recorded'}</span> },
    { id: 'to', label: 'Dropping To', minWidth: 180, get: (r) => r.to, priority: 'low', render: (r) => <span className="type-table-cell ca-wrap">{r.to || 'Not recorded'}</span> },
    { id: 'expense', label: 'Total Expense', num: true, get: (r) => (r.expense === null ? 'Not billed' : r.expense), render: (r) => (r.expense === null ? <span className="ca-muted">Not billed</span> : <span className="type-table-cell">{num2(r.expense)}</span>) },
  ],
  run(db, f) {
    const rows: OwnedRow[] = [];
    db.orders.filter((o) => o.booking && o.status === 'active').forEach((o) => {
      const { owned, share } = ownedShare(db, o);
      if (!owned.length) return;
      if (f.provider && !owned.some((c) => c.companyId === f.provider)) return;
      if (!inRange(o.orderDate, f.from, f.to) || !matchShipper(f.shipper, o.shipperKind, o.shipperId) || !has(o.orderId, f.order)) return;
      const veh = uniq(owned.map((c) => db.carriers.find((x) => x.id === c.carrierId)?.registration));
      if (f.vehicle && !veh.some((v) => has(v, f.vehicle))) return;
      if (f.yard && !owned.some((c) => c.yardId === f.yard)) return;
      const pair = (c: (typeof owned)[number], t: string) => (o.containers.length > 1 ? `${c.containerNo}: ${t}` : t);
      const from = owned.map((c) => pair(c, db.yards.find((y) => y.id === c.yardId)?.title || 'Not recorded'));
      const to = owned.map((c) => pair(c, loadingLocationName(db, o, c.loadingLocation) || 'Not recorded'));
      if (f.drop && !to.some((t) => has(t, f.drop))) return;
      const b = db.billings.find((x) => x.orderId === o.id && x.status === 'submitted');
      rows.push({
        id: o.id, orderId: o.orderId, shipper: shipperName(db, o.shipperKind, o.shipperId), date: o.orderDate,
        provider: uniq(owned.map((c) => db.companies.find((x) => x.id === c.companyId)?.name)).join(', '),
        vehicles: veh.join(', ') || 'Not recorded', containers: owned.map((c) => c.containerNo).join(', '), from: uniq(from).join('; '), to: uniq(to).join('; '),
        // Counted once per order; when an order mixes owned and outsourced trucks, only the owned containers’ share.
        expense: b ? round2(b.postedCarrierCost * share) : null,
      });
    });
    const billed = rows.filter((r) => r.expense !== null);
    const total = round2(billed.reduce((s, r) => s + (r.expense || 0), 0));
    const vehicles = uniq(rows.flatMap((r) => r.vehicles.split(', ').filter((v) => v !== 'Not recorded'))).length;
    return {
      rows,
      kpis: [
        { id: 'o', icon: 'assignment', label: 'Orders', value: rows.length },
        { id: 'v', icon: 'local_shipping', label: 'Vehicles used', value: vehicles },
        { id: 'e', icon: 'payments', label: 'Total carrier expense', value: pkr(total) },
        { id: 'n', icon: 'schedule', label: 'Not billed yet', value: rows.length - billed.length },
      ],
      totals: [{ label: 'Distinct orders', value: rows.length, int: true }, { label: 'Distinct vehicles', value: vehicles, int: true }, { label: 'Orders not billed yet', value: rows.length - billed.length, int: true }, { label: 'Grand total carrier expense', value: total, strong: true }],
      note: 'Owned providers only; they never create payables or settlements. Expense = Actual Paid for Trailer Charges, Trailer Detention and additional charges typed Carrier Service, from submitted billing (N/A charges excluded). Orders without submitted billing show Not billed.',
    };
  },
};

/* ================= UC03 Shipper Outstanding ================= */
interface OutRow { id: string; orderId: string; shipper: string; kind: ShipperKind; submitted: string; invoices: string; billed: number; received: number; unpaid: number }
interface AcctRow { shipper: string; kind: ShipperKind; gross: number; expenses: number; discounts: number; advance: number; net: number }
function asOfDb(db: DB, asOf: string): DB {
  return { ...db, ledger: db.ledger.filter((e) => isoDay(e.date) <= asOf), payments: db.payments.filter((p) => p.date <= asOf).map((p) => ({ ...p })) };
}
export const shipperOutstanding: ReportDef<OutRow> = {
  id: 'outstanding', uc: 'FR-13-UC-03', slug: 'shipper-outstanding', title: 'Shipper Outstanding', icon: 'account_balance',
  blurb: 'Unpaid orders as of a date, with each shipper’s whole-account balance: adjustments, advance and net dues.',
  filters: [
    { id: 'asOf', label: 'As of Date', type: 'date', def: todayISO },
    { id: 'shipper', label: 'Shipper', type: 'select', options: shipperOpts },
    { id: 'order', label: 'Order ID', type: 'text', placeholder: 'All orders' },
  ],
  rowId: (r) => r.id,
  defaultSort: { id: 'submitted', dir: 'asc' },
  cols: [
    { id: 'orderId', label: 'Order ID', minWidth: 190, get: (r) => r.orderId, render: (r) => <a className="ca-link" href={`/order-billings/${r.id}?tab=invoices`}>{r.orderId}</a> },
    { id: 'shipper', label: 'Shipper', minWidth: 180, get: (r) => r.shipper, render: (r) => <span className="ca-inline"><span className="type-table-cell">{r.shipper}</span>{kindTag(r.kind)}</span> },
    { id: 'submitted', label: 'First Submitted', width: 140, date: true, get: (r) => r.submitted },
    { id: 'invoices', label: 'Current Invoice', minWidth: 170, get: (r) => r.invoices },
    { id: 'billed', label: 'Billed', num: true, get: (r) => r.billed, priority: 'medium' },
    { id: 'received', label: 'Received', num: true, get: (r) => r.received, priority: 'medium' },
    { id: 'unpaid', label: 'Unpaid Amount', num: true, get: (r) => r.unpaid },
  ],
  run(db, f) {
    const asOf = f.asOf || todayISO();
    const snap = asOfDb(db, asOf);
    const shippers = shipperOpts(db).map((x) => parseRef(x.value)!).filter((p) => matchShipper(f.shipper, p.kind, p.id));
    const rows: OutRow[] = [];
    const acct: AcctRow[] = [];
    shippers.forEach((p) => {
      const b = shipperBalance(snap, p.kind, p.id);
      if (!b.billed && !b.received && !b.expenses && !b.discounts) return;
      const name = shipperName(db, p.kind, p.id);
      const mine = b.orders.filter((o) => o.outstanding > 0);
      mine.forEach((x) => {
        const o = db.orders.find((r) => r.id === x.orderId)!;
        if (!has(o.orderId, f.order)) return;
        const bl = db.billings.find((r) => r.orderId === x.orderId)!;
        const inv = current(bl).filter((i) => isoDay(i.issuedAt) <= asOf);
        rows.push({ id: o.id, orderId: o.orderId, shipper: name, kind: p.kind, submitted: firstSubmitted(bl), invoices: inv.map((i) => i.number).join(', ') || 'N/A', billed: x.billed, received: x.received, unpaid: round2(x.outstanding) });
      });
      if (b.orderOutstanding || b.expenses || b.discounts || b.advance) acct.push({ shipper: name, kind: p.kind, gross: b.orderOutstanding, expenses: b.expenses, discounts: b.discounts, advance: b.advance, net: round2(b.outstanding - b.advance) });
    });
    const gross = round2(rows.reduce((s, r) => s + r.unpaid, 0));
    const adv = round2(acct.reduce((s, r) => s + r.advance, 0));
    const net = round2(acct.reduce((s, r) => s + r.net, 0));
    const acctCols: RCol<AcctRow>[] = [
      { id: 'shipper', label: 'Shipper', get: (r) => `${r.shipper} (${r.kind})` },
      { id: 'gross', label: 'Gross Unpaid Orders', num: true, get: (r) => r.gross },
      { id: 'exp', label: '+ Additional Expenses', num: true, get: (r) => r.expenses },
      { id: 'disc', label: '− Discounts', num: true, get: (r) => r.discounts },
      { id: 'adv', label: '− Available Advance', num: true, get: (r) => r.advance },
      { id: 'net', label: 'Net Dues / (Credit)', num: true, get: (r) => r.net, render: (r) => <b className={r.net < 0 ? 'ca-neg' : ''}>{r.net < 0 ? `(${num2(-r.net)}) credit` : num2(r.net)}</b> },
    ];
    return {
      rows,
      kpis: [
        { id: 'o', icon: 'assignment', label: 'Unsettled orders', value: rows.length },
        { id: 'g', icon: 'receipt_long', label: 'Gross unpaid orders', value: pkr(gross) },
        { id: 'a', icon: 'payments', label: 'Available advance', value: pkr(adv) },
        { id: 'n', icon: 'stat-money', label: 'Net account dues', value: pkr(net) },
      ],
      totals: [{ label: 'Unsettled orders', value: rows.length, int: true }, { label: 'Gross unpaid order amount', value: gross, strong: true }, { label: 'Whole-account additional expenses', value: round2(acct.reduce((s, r) => s + r.expenses, 0)) }, { label: 'Whole-account discounts', value: round2(acct.reduce((s, r) => s + r.discounts, 0)) }, { label: 'Whole-account available advance', value: adv }, { label: 'Whole-account net dues', value: net, strong: true }],
      sections: [{ title: 'Whole-account summary (per shipper)', cols: acctCols, rows: acct, note: `Balances as of ${dmy(asOf)} from each shipper’s ledger. The Order ID filter restricts order rows only; this summary is always the whole-account balance. Additional expenses, discounts and advance are shown once per shipper and never spread across orders.` }],
      note: 'Settled orders, draft billing and replaced invoices are excluded. Payments are applied to orders; any unapplied amount stays as advance.',
    };
  },
};

/* ================= UC04 Collection and Settlement ================= */
interface SetRow { id: string; receiptNo: string; date: string; category: string; party: string; method: string; cheque: string; received: number | null; paid: number | null; attachment: string; allocations: string; remarks: string; catKey: string }
export const collectionSettlement: ReportDef<SetRow> = {
  id: 'collection', uc: 'FR-13-UC-04', slug: 'collection-and-settlement', title: 'Collection and Settlement', icon: 'payments',
  blurb: 'Every saved settlement: receipts from shippers and payments to providers, with separate incoming and outgoing totals.',
  filters: [
    { id: 'from', label: 'Date From', type: 'date' },
    { id: 'to', label: 'Date To', type: 'date' },
    { id: 'category', label: 'Category', type: 'select', options: () => (Object.keys(CATEGORY_LABEL) as (keyof typeof CATEGORY_LABEL)[]).map((k) => ({ value: k, label: CATEGORY_LABEL[k] })) },
    { id: 'party', label: 'Party', type: 'select', options: (db) => [...shipperOpts(db), ...outsourced(db).map((c) => ({ value: c.id, label: `${c.name} (Carrier)` }))] },
    { id: 'method', label: 'Payment Method', type: 'select', options: () => PAYMENT_TYPES.map((m) => ({ value: m, label: m })) },
    { id: 'sid', label: 'Settlement ID', type: 'text', placeholder: 'All settlements' },
  ],
  ranges: [['from', 'to']],
  rowId: (r) => r.id,
  defaultSort: { id: 'date', dir: 'desc' },
  cols: [
    { id: 'receiptNo', label: 'Settlement ID', width: 140, get: (r) => r.receiptNo },
    { id: 'date', label: 'Date', width: 110, date: true, get: (r) => r.date },
    { id: 'category', label: 'Category', minWidth: 200, get: (r) => r.category },
    { id: 'party', label: 'Party', minWidth: 170, get: (r) => r.party },
    { id: 'method', label: 'Payment Method', minWidth: 140, get: (r) => r.method, priority: 'medium' },
    { id: 'cheque', label: 'Cheque No.', width: 110, get: (r) => r.cheque, priority: 'low' },
    { id: 'received', label: 'Received', num: true, get: (r) => r.received, render: (r) => (r.received === null ? <span className="ca-muted">—</span> : <span className="type-table-cell">{num2(r.received)}</span>) },
    { id: 'paid', label: 'Paid', num: true, get: (r) => r.paid, render: (r) => (r.paid === null ? <span className="ca-muted">—</span> : <span className="type-table-cell">{num2(r.paid)}</span>) },
    { id: 'attachment', label: 'Attachment', minWidth: 120, get: (r) => r.attachment, priority: 'low' },
    { id: 'allocations', label: 'Order Allocations', minWidth: 200, get: (r) => r.allocations, priority: 'low' },
    { id: 'remarks', label: 'Remarks', minWidth: 180, get: (r) => r.remarks, priority: 'low' },
  ],
  run(db, f) {
    const rows: SetRow[] = settlementRows(db).filter((s) => inRange(s.date, f.from, f.to) && (!f.category || s.category === f.category) && (!f.party || s.partyRef === f.party) && (!f.method || s.method === f.method) && has(s.receiptNo, f.sid)).map((s) => {
      const p = db.payments.find((x) => x.id === s.id);
      const c = db.carrierPayments.find((x) => x.id === s.id);
      const adv = p ? round2(p.amount - p.allocations.reduce((t, a) => t + a.amount, 0)) : 0;
      return {
        id: s.id, receiptNo: s.receiptNo, date: s.date, catKey: s.category, category: CATEGORY_LABEL[s.category], party: s.party, method: payType(s.method), cheque: s.method === 'Cheque' ? s.reference || 'N/A' : 'N/A',
        received: s.category === 'shipper' ? s.amount : null, paid: s.category !== 'shipper' ? s.amount : null, attachment: s.attachment?.name || 'None',
        allocations: p ? [...p.allocations.map((a) => `${db.orders.find((o) => o.id === a.orderId)?.orderId} · ${num2(a.amount)}`), ...(adv > 0 ? [`Advance · ${num2(adv)}`] : [])].join('; ') || 'N/A' : 'N/A',
        remarks: (p?.notes || c?.notes || '') || 'N/A',
      };
    });
    const rec = round2(rows.reduce((s, r) => s + (r.received || 0), 0));
    const paid = round2(rows.reduce((s, r) => s + (r.paid || 0), 0));
    const byCat = (Object.keys(CATEGORY_LABEL) as (keyof typeof CATEGORY_LABEL)[]).map((k) => ({ cat: CATEGORY_LABEL[k], n: rows.filter((r) => r.catKey === k).length, amt: round2(rows.filter((r) => r.catKey === k).reduce((s, r) => s + (r.received || r.paid || 0), 0)), dir: k === 'shipper' ? 'Incoming' : 'Outgoing' }));
    return {
      rows,
      kpis: [
        { id: 'n', icon: 'account_balance', label: 'Settlements', value: rows.length },
        { id: 'r', icon: 'stat-money', label: 'Total received', value: pkr(rec) },
        { id: 'p', icon: 'payments', label: 'Total paid', value: pkr(paid) },
        { id: 'a', icon: 'attach_file', label: 'With attachment', value: rows.filter((r) => r.attachment !== 'None').length },
      ],
      totals: [{ label: 'Settlement count', value: rows.length, int: true }, { label: 'Total received (incoming)', value: rec, strong: true }, { label: 'Total paid (outgoing)', value: paid, strong: true }],
      sections: [{ title: 'Totals by category', rows: byCat, cols: [
        { id: 'cat', label: 'Category', get: (r) => r.cat }, { id: 'dir', label: 'Direction', get: (r) => r.dir }, { id: 'n', label: 'Count', num: true, int: true, get: (r) => r.n }, { id: 'amt', label: 'Amount', num: true, get: (r) => r.amt },
      ] }],
      note: 'Advances are part of the receipt or payment, not an extra cash movement. Order allocations come from the saved settlement, never from remarks. Attachments are listed by name only.',
    };
  },
};

/* ================= UC05 Carrier Payables ================= */
interface PayRow { id: string; code: string; name: string; expense: number; paid: number; payable: number; advance: number }
interface PayTxn { date: string; ref: string; type: string; description: string; debit: number; credit: number; balance: number }
export const carrierPayables: ReportDef<PayRow, PayTxn> = {
  id: 'payables', uc: 'FR-13-UC-05', slug: 'carrier-payables', title: 'Carrier Payables', icon: 'local_shipping',
  blurb: 'Outsourced carrier balances as of a date: expenses, payments, payable and advance paid, with ledger detail.',
  filters: [
    { id: 'asOf', label: 'As of Date', type: 'date', def: todayISO },
    { id: 'provider', label: 'Outsourced Provider', type: 'select', options: (db) => outsourced(db).map((c) => ({ value: c.id, label: c.name })) },
    { id: 'bal', label: 'Balance', type: 'select', options: () => [{ value: 'payable', label: 'Payable only' }, { value: 'advance', label: 'Advance only' }] },
    { id: 'order', label: 'Order ID (detail only)', type: 'text', placeholder: 'All orders' },
  ],
  rowId: (r) => r.id,
  defaultSort: { id: 'payable', dir: 'desc' },
  cols: [
    { id: 'code', label: 'Provider ID', width: 120, get: (r) => r.code },
    { id: 'name', label: 'Provider Name', minWidth: 200, get: (r) => r.name, render: (r) => <a className="ca-link" href={`/settlement-management/carrier-service-ledger/${r.id}`}>{r.name}</a> },
    { id: 'expense', label: 'Carrier Expense', num: true, get: (r) => r.expense },
    { id: 'paid', label: 'Payments', num: true, get: (r) => r.paid },
    { id: 'payable', label: 'Outstanding Payable', num: true, get: (r) => r.payable },
    { id: 'advance', label: 'Advance Paid', num: true, get: (r) => r.advance },
  ],
  run(db, f) {
    const asOf = f.asOf || todayISO();
    const detail: Record<string, PayTxn[]> = {};
    const rows: PayRow[] = outsourced(db).filter((c) => !f.provider || c.id === f.provider).map((c) => {
      const t = carrierTxns(db, c.id).filter((x) => isoDay(x.date) <= asOf);
      let run = 0;
      detail[c.id] = t.map((x) => { run = round2(run + x.credit - x.debit); return { date: x.date, ref: x.ref, type: x.type, description: x.description, debit: x.debit, credit: x.credit, balance: run }; }).filter((x) => !f.order || (x.type === 'Carrier Expense' && has(x.ref, f.order)));
      const expense = round2(t.reduce((s, x) => s + x.credit, 0)), paid = round2(t.reduce((s, x) => s + x.debit, 0));
      return { id: c.id, code: carrierCode(db, c.id), name: c.name, expense, paid, payable: Math.max(round2(expense - paid), 0), advance: Math.max(round2(paid - expense), 0) };
    }).filter((r) => (f.bal === 'payable' ? r.payable > 0 : f.bal === 'advance' ? r.advance > 0 : true));
    const sum = (k: keyof PayRow) => round2(rows.reduce((s, r) => s + (r[k] as number), 0));
    return {
      rows,
      kpis: [
        { id: 'n', icon: 'local_shipping', label: 'Providers', value: rows.length },
        { id: 'e', icon: 'receipt_long', label: 'Carrier expenses', value: pkr(sum('expense')) },
        { id: 'p', icon: 'stat-money', label: 'Outstanding payables', value: pkr(sum('payable')) },
        { id: 'a', icon: 'payments', label: 'Advances paid', value: pkr(sum('advance')) },
      ],
      totals: [{ label: 'Providers', value: rows.length, int: true }, { label: 'Carrier expenses', value: sum('expense') }, { label: 'Payments', value: sum('paid') }, { label: 'Outstanding payables', value: sum('payable'), strong: true }, { label: 'Advances paid', value: sum('advance'), strong: true }],
      detail: {
        title: (r) => `Ledger detail: ${r.name}${f.order ? ` · Order ID contains “${f.order}”` : ''}`, key: (r) => r.code, rows: (r) => detail[r.id] || [], empty: 'No ledger transactions up to this date.',
        cols: [
          { id: 'date', label: 'Date', get: (x) => dmy(x.date) }, { id: 'ref', label: 'Order / Settlement ID', get: (x) => x.ref }, { id: 'type', label: 'Type', get: (x) => x.type }, { id: 'description', label: 'Description', get: (x) => x.description },
          { id: 'debit', label: 'Debit', num: true, get: (x) => x.debit || null }, { id: 'credit', label: 'Credit', num: true, get: (x) => x.credit || null }, { id: 'balance', label: 'Balance', num: true, get: (x) => x.balance, render: (x) => (x.balance < 0 ? `${num2(-x.balance)} Adv.` : num2(x.balance)) },
        ],
      },
      note: 'Owned providers are excluded. Payables use Actual Paid only (Billed to Shipper and the CA difference don’t count), and each order’s cost is split across its containers so nothing is counted twice. A credit balance is payable; an excess debit is advance paid.',
    };
  },
};

/* ================= UC06 Additional Entry ================= */
interface AeRow { id: string; entryId: string; date: string; shipper: string; type: string; head: string; amount: number; effect: string; remarks: string; by: string; signed: number }
export const additionalEntryReport: ReportDef<AeRow, AeRow> = {
  id: 'additional', uc: 'FR-13-UC-06', slug: 'additional-entry', title: 'Additional Entry', icon: 'add_circle',
  blurb: 'Additional expenses and discounts recorded against shippers, with their effect on dues.',
  filters: [
    { id: 'from', label: 'Created From', type: 'date' },
    { id: 'to', label: 'Created To', type: 'date' },
    { id: 'shipper', label: 'Shipper', type: 'select', options: shipperOpts },
    { id: 'type', label: 'Type', type: 'select', options: () => [{ value: 'expense', label: 'Additional Expense' }, { value: 'discount', label: 'Discount' }] },
    { id: 'entry', label: 'Entry ID', type: 'text', placeholder: 'All entries' },
    { id: 'q', label: 'Search Head / Remarks', type: 'text', placeholder: 'Any text' },
  ],
  ranges: [['from', 'to']],
  rowId: (r) => r.id,
  defaultSort: { id: 'date', dir: 'desc' },
  cols: [
    { id: 'entryId', label: 'Entry ID', width: 140, get: (r) => r.entryId },
    { id: 'date', label: 'Created', width: 110, date: true, get: (r) => r.date },
    { id: 'shipper', label: 'Shipper', minWidth: 180, get: (r) => r.shipper },
    { id: 'type', label: 'Type', width: 170, get: (r) => r.type, render: (r) => <L.StatusBadge status={r.type === 'Discount' ? 'paid' : 'pending'} tone={r.type === 'Discount' ? 'success' : 'warning'} label={r.type} /> },
    { id: 'head', label: 'Expense Head', minWidth: 180, get: (r) => r.head },
    { id: 'amount', label: 'Amount', num: true, get: (r) => r.amount },
    { id: 'effect', label: 'Effect on Dues', minWidth: 140, get: (r) => r.effect, priority: 'medium' },
  ],
  run(db, f) {
    const rows: AeRow[] = (db.adjustments || []).filter((a) => inRange(a.createdAt, f.from, f.to) && matchShipper(f.shipper, a.shipperKind, a.shipperId) && (!f.type || a.type === f.type) && has(a.entryId, f.entry) && (!f.q || has(a.head, f.q) || has(a.remarks, f.q)))
      .map((a) => ({ id: a.id, entryId: a.entryId, date: a.createdAt, shipper: `${shipperName(db, a.shipperKind, a.shipperId)} (${a.shipperKind})`, type: a.type === 'expense' ? 'Additional Expense' : 'Discount', head: a.head, amount: a.amount, effect: a.type === 'expense' ? 'Increases dues' : 'Reduces dues', remarks: a.remarks || 'N/A', by: a.createdBy, signed: a.type === 'expense' ? a.amount : -a.amount }));
    const ex = round2(rows.filter((r) => r.signed > 0).reduce((s, r) => s + r.amount, 0)), ds = round2(rows.filter((r) => r.signed < 0).reduce((s, r) => s + r.amount, 0));
    return {
      rows,
      kpis: [
        { id: 'n', icon: 'add_circle', label: 'Entries', value: rows.length },
        { id: 'e', icon: 'receipt_long', label: 'Additional expenses', value: pkr(ex) },
        { id: 'd', icon: 'payments', label: 'Discounts', value: pkr(ds) },
        { id: 't', icon: 'stat-money', label: 'Net adjustment', value: pkr(ex - ds) },
      ],
      totals: [{ label: 'Entry count', value: rows.length, int: true }, { label: 'Total additional expenses', value: ex }, { label: 'Total discounts', value: ds }, { label: 'Net adjustment (expenses − discounts)', value: round2(ex - ds), strong: true }],
      detail: { title: (r) => `Entry ${r.entryId}`, key: (r) => r.entryId, rows: (r) => [r], cols: [{ id: 'remarks', label: 'Remarks', get: (x) => x.remarks }, { id: 'by', label: 'Created By', get: (x) => x.by }] },
      note: 'Each entry posts once to its shipper’s ledger. Order references in remarks are text only; entries are excluded from order billing difference totals.',
    };
  },
};

/* ================= UC07 Order Operations ================= */
interface OpRow { id: string; orderId: string; date: string; shipper: string; status: string; booking: string; bookingDate: string; line: string; cro: string; provider: string; containers: number; gd: string; gdDate: string; vessel: string; mBooking: boolean; mTransport: boolean; mGd: boolean | null; mVessel: boolean; o: Order }
interface OpCtr { no: string; provider: string; vehicle: string; yard: string; loading: string; pickup: string; loaded: string; gateIn: string; status: string }
const rec = (b: boolean | null) => (b === null ? 'N/A' : b ? 'Recorded' : 'Not recorded');
const recCell = (b: boolean | null) => (b === null ? <span className="ca-muted">N/A</span> : <L.StatusBadge status={b ? 'active' : 'pending'} tone={b ? 'success' : 'neutral'} label={b ? 'Recorded' : 'Not recorded'} />);
export const orderOperations: ReportDef<OpRow, OpCtr> = {
  id: 'operations', uc: 'FR-13-UC-07', slug: 'order-operations', title: 'Order Operations', icon: 'assignment',
  blurb: 'Each order’s booking, transport, GD and vessel information, with what is recorded and what isn’t yet.',
  filters: [
    { id: 'from', label: 'Order Date From', type: 'date' },
    { id: 'to', label: 'Order Date To', type: 'date' },
    { id: 'shipper', label: 'Shipper', type: 'select', options: shipperOpts },
    { id: 'order', label: 'Order ID', type: 'text', placeholder: 'All orders' },
    { id: 'status', label: 'Order Status', type: 'select', options: () => [{ value: 'pending', label: 'Pending' }, { value: 'completed', label: 'Completed' }, { value: 'inactive', label: 'Inactive' }] },
    { id: 'line', label: 'Shipping Line', type: 'select', options: (db) => db.lines.map((l) => ({ value: l.id, label: l.name })) },
    { id: 'provider', label: 'Carrier Provider', type: 'select', options: (db) => db.companies.map((c) => ({ value: c.id, label: c.name })) },
    { id: 'booking', label: 'Booking No.', type: 'text', placeholder: 'All bookings' },
    { id: 'gd', label: 'GD Reference', type: 'text', placeholder: 'All GDs' },
    { id: 'missing', label: 'Missing Milestone', type: 'select', options: () => [{ value: 'booking', label: 'Booking' }, { value: 'transport', label: 'Transport' }, { value: 'gd', label: 'GD' }, { value: 'vessel', label: 'Vessel' }] },
  ],
  ranges: [['from', 'to']],
  rowId: (r) => r.id,
  defaultSort: { id: 'date', dir: 'desc' },
  cols: [
    { id: 'orderId', label: 'Order ID', minWidth: 190, get: (r) => r.orderId, render: (r) => <a className="ca-link" href={`/orders/${r.id}`}>{r.orderId}</a> },
    { id: 'date', label: 'Order Date', width: 110, date: true, get: (r) => r.date },
    { id: 'shipper', label: 'Shipper', minWidth: 160, get: (r) => r.shipper },
    { id: 'status', label: 'Status', minWidth: 150, get: (r) => r.status },
    { id: 'booking', label: 'Booking No.', minWidth: 140, get: (r) => r.booking || 'Not recorded', priority: 'medium' },
    { id: 'line', label: 'Shipping Line', minWidth: 120, get: (r) => r.line || 'Not recorded', priority: 'low' },
    { id: 'containers', label: 'Containers', num: true, int: true, get: (r) => r.containers, priority: 'medium' },
    { id: 'vessel', label: 'Vessel · Voyage', minWidth: 150, get: (r) => r.vessel || 'Not recorded', priority: 'low' },
    { id: 'mBooking', label: 'Booking', width: 130, get: (r) => rec(r.mBooking), render: (r) => recCell(r.mBooking) },
    { id: 'mTransport', label: 'Transport', width: 130, get: (r) => rec(r.mTransport), render: (r) => recCell(r.mTransport) },
    { id: 'mGd', label: 'GD', width: 130, get: (r) => rec(r.mGd), render: (r) => recCell(r.mGd) },
    { id: 'mVessel', label: 'Vessel', width: 130, get: (r) => rec(r.mVessel), render: (r) => recCell(r.mVessel) },
  ],
  run(db, f) {
    const rows: OpRow[] = db.orders.filter((o) => inRange(o.orderDate, f.from, f.to) && matchShipper(f.shipper, o.shipperKind, o.shipperId) && has(o.orderId, f.order) && (!f.status || orderStatusKey(o) === f.status)
      && (!f.line || o.booking?.lineId === f.line) && (!f.provider || o.containers.some((c) => c.companyId === f.provider) || o.booking?.companyId === f.provider) && has(o.booking?.bookingNo, f.booking) && has(o.gd?.gdNumber, f.gd))
      .map((o) => {
        const st = stageOf(o);
        const stateLabel = STATES.find((s) => s.id === st)?.label;
        const v = db.vessels.find((x) => x.id === o.vessel?.vesselId);
        const lc = o.shipperKind === 'LC';
        return {
          id: o.id, orderId: o.orderId, date: o.orderDate, shipper: shipperName(db, o.shipperKind, o.shipperId), o,
          status: `${orderStatusBadge(o).label || 'Inactive'}${o.status === 'active' && st !== 'completed' && stateLabel ? ` · ${stateLabel}` : ''}`,
          booking: o.booking?.bookingNo || '', bookingDate: o.booking?.bookingDate || '', line: db.lines.find((l) => l.id === o.booking?.lineId)?.name || '', cro: o.booking?.cro ? 'Available' : 'Not recorded',
          provider: uniq(o.containers.map((c) => db.companies.find((x) => x.id === c.companyId)?.name)).join(', '), containers: o.containers.length,
          gd: o.gd?.gdNumber || '', gdDate: o.gd?.gdDate || '', vessel: v ? `${v.name} · ${o.vessel?.voyageNo}` : '',
          mBooking: !!o.booking, mTransport: trackingDone(o), mGd: lc ? gdAgentDone(o) : o.gd?.gdNumber ? true : null, mVessel: !!o.vessel,
        };
      })
      .filter((r) => !f.missing || (f.missing === 'booking' ? !r.mBooking : f.missing === 'transport' ? !r.mTransport : f.missing === 'gd' ? r.mGd === false : !r.mVessel));
    const ctr = rows.reduce((s, r) => s + r.containers, 0);
    const full = rows.filter((r) => r.mBooking && r.mTransport && r.mGd !== false && r.mVessel).length;
    const label = f.missing ? ({ booking: 'Booking', transport: 'Transport', gd: 'GD', vessel: 'Vessel' } as Record<string, string>)[f.missing] : '';
    return {
      rows,
      kpis: [
        { id: 'o', icon: 'assignment', label: 'Orders', value: rows.length },
        { id: 'c', icon: 'inventory_2', label: 'Containers', value: ctr },
        { id: 'f', icon: 'check_circle', label: 'All milestones recorded', value: full },
        { id: 'm', icon: 'schedule', label: label ? `${label} not recorded` : 'Missing information', value: rows.length - full },
      ],
      totals: [{ label: 'Distinct orders', value: rows.length, int: true }, { label: 'Containers', value: ctr, int: true }, { label: 'Orders with all milestones recorded', value: full, int: true }, { label: label ? `Orders without ${label}` : 'Orders with information not recorded', value: rows.length - full, int: true }],
      detail: {
        title: (r) => `${r.orderId} · Booking ${r.booking || 'Not recorded'}${r.bookingDate ? ` (${dmy(r.bookingDate)})` : ''} · CRO ${r.cro} · GD ${r.gd || (r.mGd === null ? 'N/A' : 'Not recorded')}${r.gdDate ? ` (${dmy(r.gdDate)})` : ''}`,
        key: (r) => r.orderId, empty: 'No containers recorded.',
        rows: (r) => r.o.containers.map((c) => ({
          no: c.containerNo || 'Not recorded', provider: db.companies.find((x) => x.id === c.companyId)?.name || 'Not recorded', vehicle: db.carriers.find((x) => x.id === c.carrierId)?.registration || 'Not recorded',
          yard: db.yards.find((y) => y.id === c.yardId)?.title || 'Not recorded', loading: loadingLocationName(db, r.o, c.loadingLocation) || 'Not recorded',
          pickup: c.pickupDate ? dmy(c.pickupDate) : 'Not recorded', loaded: c.loadingDate ? dmy(c.loadingDate) : 'Not recorded', gateIn: c.gateInDate ? dmy(c.gateInDate) : 'Not recorded', status: CONTAINER_STATUS[containerStatus(c)].label,
        })),
        cols: [
          { id: 'no', label: 'Container', get: (x) => x.no }, { id: 'provider', label: 'Carrier Provider', get: (x) => x.provider }, { id: 'vehicle', label: 'Vehicle', get: (x) => x.vehicle },
          { id: 'yard', label: 'Empty Yard', get: (x) => x.yard }, { id: 'loading', label: 'Loading Location', get: (x) => x.loading },
          { id: 'pickup', label: 'Pick Up', get: (x) => x.pickup }, { id: 'loaded', label: 'Loading', get: (x) => x.loaded }, { id: 'gateIn', label: 'Gate-In', get: (x) => x.gateIn }, { id: 'status', label: 'Status', get: (x) => x.status },
        ],
      },
      note: 'Read-only. Unavailable information is shown as Not recorded; no milestone is marked overdue. GD is N/A for My Shipper (NLC) orders without a GD. Containers are counted separately and never repeat an order in the order counts.',
    };
  },
};

/* ================= UC08 Dray Off ================= */
interface DrayRow { id: string; caseKey: string; date: string; orderRef: string; orderId: string; shipper: string; container: string; booking: string; reason: string; status: string; by: string }
export const drayOffReport: ReportDef<DrayRow> = {
  id: 'drayoff', uc: 'FR-13-UC-08', slug: 'dray-off', title: 'Dray Off', icon: 'local_shipping',
  blurb: 'Containers taken out of the terminal after gate-in, one row per container, with the recorded reason.',
  filters: [
    { id: 'from', label: 'Case Date From', type: 'date' },
    { id: 'to', label: 'Case Date To', type: 'date' },
    { id: 'shipper', label: 'Shipper', type: 'select', options: shipperOpts },
    { id: 'order', label: 'Order ID', type: 'text', placeholder: 'All orders' },
    { id: 'container', label: 'Container No.', type: 'text', placeholder: 'All containers' },
    { id: 'booking', label: 'Booking No.', type: 'text', placeholder: 'All bookings' },
    { id: 'status', label: 'Status', type: 'select', options: () => [{ value: 'Drayed Off', label: 'Drayed Off' }] },
  ],
  ranges: [['from', 'to']],
  rowId: (r) => r.id,
  defaultSort: { id: 'date', dir: 'desc' },
  cols: [
    { id: 'date', label: 'Case Date', width: 130, date: true, get: (r) => r.date },
    { id: 'orderId', label: 'Order ID', minWidth: 190, get: (r) => r.orderId, render: (r) => <a className="ca-link" href={`/orders/${r.orderRef}?tab=drayoff`}>{r.orderId}</a> },
    { id: 'shipper', label: 'Shipper', minWidth: 160, get: (r) => r.shipper },
    { id: 'container', label: 'Container No.', minWidth: 140, get: (r) => r.container },
    { id: 'booking', label: 'Booking No.', minWidth: 140, get: (r) => r.booking || 'Not recorded', priority: 'medium' },
    { id: 'reason', label: 'Reason', minWidth: 220, get: (r) => r.reason, render: (r) => <span className="type-table-cell ca-wrap">{r.reason}</span> },
    { id: 'status', label: 'Status', width: 130, get: (r) => r.status, render: (r) => <L.StatusBadge status="pending" tone="warning" label={r.status} /> },
    { id: 'by', label: 'Recorded By', minWidth: 130, get: (r) => r.by, priority: 'low' },
  ],
  run(db, f) {
    const rows: DrayRow[] = [];
    db.orders.forEach((o) => o.containers.forEach((c) => {
      if (!c.drayOff) return;
      const r = { id: `${o.id}-${c.id}`, caseKey: `${o.id}|${c.drayOff.at}`, date: c.drayOff.at, orderRef: o.id, orderId: o.orderId, shipper: shipperName(db, o.shipperKind, o.shipperId), container: c.containerNo, booking: o.booking?.bookingNo || '', reason: c.drayOff.reason, status: 'Drayed Off', by: c.drayOff.by };
      if (!inRange(r.date, f.from, f.to) || !matchShipper(f.shipper, o.shipperKind, o.shipperId) || !has(r.orderId, f.order) || !has(r.container, f.container) || !has(r.booking, f.booking) || (f.status && r.status !== f.status)) return;
      rows.push(r);
    }));
    const cases = uniq(rows.map((r) => r.caseKey)).length, orders = uniq(rows.map((r) => r.orderRef)).length;
    return {
      rows,
      kpis: [
        { id: 'c', icon: 'local_shipping', label: 'Dray Off cases', value: cases },
        { id: 'o', icon: 'assignment', label: 'Affected orders', value: orders },
        { id: 'n', icon: 'inventory_2', label: 'Affected containers', value: rows.length },
        { id: 's', icon: 'check_circle', label: 'Status: Drayed Off', value: rows.filter((r) => r.status === 'Drayed Off').length },
      ],
      totals: [{ label: 'Distinct Dray Off cases', value: cases, int: true }, { label: 'Affected orders', value: orders, int: true }, { label: 'Affected containers', value: rows.length, int: true }, { label: 'Status · Drayed Off', value: rows.length, int: true }],
      note: 'Only recorded Dray Off actions are listed; nothing is inferred from missing milestones or cancelled bookings. A case is one Dray Off action on an order (it can cover several containers); the workflow has no separate case reference, so none is shown.',
    };
  },
};

export const REPORTS: ReportDef[] = [orderBillingDifference, ownedCarrierService, shipperOutstanding, collectionSettlement, carrierPayables, additionalEntryReport, orderOperations, drayOffReport];
