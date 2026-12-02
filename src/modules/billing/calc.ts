import type { Billing, ChargeLine, DB, Invoice, InvoiceKind, LedgerEntry, Order, ServiceKey, ServiceTax } from '../../store/types';
import { CARRIER_HEADS } from '../../store/billingRef';

/* Pure billing maths (FR-09). All money in the ledger is PKR. */

export const billTo = (l: ChargeLine) => (l.same ? l.actualPaid : l.billToShipper) || 0;
export const isMoney = (l: ChargeLine) => l.currency !== 'DAYS';
export const countsAsCarrier = (l: ChargeLine) => (l.additional ? l.expenseType === 'carrier' : CARRIER_HEADS.includes(l.head));

export interface SectionTotals { pkr: number; usd: number; subtotalPkr: number; serviceAmount: number; salesTax: number; total: number; carrier: number; needsRate: boolean }
export function sectionTotals(lines: ChargeLine[], tax: ServiceTax, service: ServiceKey, rate: number | null): SectionTotals {
  const ls = lines.filter((l) => l.service === service && isMoney(l));
  const pkr = ls.filter((l) => l.currency === 'PKR').reduce((s, l) => s + billTo(l), 0);
  const usd = ls.filter((l) => l.currency === 'USD').reduce((s, l) => s + billTo(l), 0);
  /* Service charges are billed from the section's Service Amount (there is no Services Charges row). */
  const subtotalPkr = round2(pkr + usd * (rate || 0) + (tax.serviceAmount || 0));
  const salesTax = tax.salesTax || 0;
  const carrier = ls.filter(countsAsCarrier).reduce((s, l) => s + (l.actualPaid || 0) * (l.currency === 'USD' ? rate || 0 : 1), 0);
  return { pkr, usd, subtotalPkr, serviceAmount: tax.serviceAmount || 0, salesTax, total: round2(subtotalPkr + salesTax), carrier: round2(carrier), needsRate: usd > 0 };
}
export function billingTotals(b: Pick<Billing, 'lines' | 'tax' | 'exchangeRate'>) {
  const ca = sectionTotals(b.lines, b.tax.ca, 'ca', b.exchangeRate);
  const ff = sectionTotals(b.lines, b.tax.ff, 'ff', b.exchangeRate);
  return { ca, ff, total: round2(ca.total + ff.total), carrier: round2(ca.carrier + ff.carrier), needsRate: ca.needsRate || ff.needsRate };
}
export const round2 = (n: number) => Math.round(n * 100) / 100;

/* ---------- Validation (Save as Draft and Submit) ---------- */
export const TAX_MSG = 'Enter a Service Amount greater than zero when the Sales Tax Amount is greater than zero.';
export function billingErrors(b: Pick<Billing, 'lines' | 'tax' | 'exchangeRate' | 'rateDate'>, submitting: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  (['ca', 'ff'] as ServiceKey[]).forEach((k) => {
    const t = b.tax[k];
    if ((t.salesTax || 0) > 0 && !((t.serviceAmount || 0) > 0)) e[`${k}.serviceAmount`] = TAX_MSG;
    if ((t.salesTax || 0) < 0) e[`${k}.salesTax`] = 'The Sales Tax Amount can’t be negative';
  });
  b.lines.forEach((l) => {
    if ((l.actualPaid || 0) < 0) e[`${l.id}.actualPaid`] = 'Amounts can’t be negative';
    if (!l.same && (l.billToShipper || 0) < 0) e[`${l.id}.billToShipper`] = 'Amounts can’t be negative';
  });
  if (submitting) {
    const t = billingTotals(b);
    if (t.needsRate && !((b.exchangeRate || 0) > 0)) e.exchangeRate = 'Enter the USD-to-PKR exchange rate. It applies to both service sections.';
    if (t.needsRate && !b.rateDate) e.rateDate = 'Select the rate date';
    if (t.total <= 0) e.total = 'Add at least one charge to bill before submitting';
  }
  return e;
}

/* ---------- Invoice numbers: INV-DDMMRRRR, unique ---------- */
export function newInvoiceNumber(db: DB, taken: string[], at = new Date()): string {
  const used = new Set([...taken, ...db.billings.flatMap((b) => b.invoices.map((i) => i.number))]);
  const ddmm = String(at.getDate()).padStart(2, '0') + String(at.getMonth() + 1).padStart(2, '0');
  let n = '';
  do n = `INV-${ddmm}${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`; while (used.has(n));
  return n;
}

export interface PlannedInvoice { kind: InvoiceKind; number: string; replaces?: string[]; amount: number; serviceAmount: number; salesTax: number; isNew: boolean }
/** What a submission will issue: keeps numbers when the arrangement is unchanged, replaces them when it changes. */
export function planInvoices(db: DB, current: Billing, draft: Pick<Billing, 'lines' | 'tax' | 'exchangeRate' | 'arrangement'>): PlannedInvoice[] {
  const t = billingTotals(draft);
  const live = current.invoices.filter((i) => i.status === 'current');
  const kinds: InvoiceKind[] = draft.arrangement === 'consolidated' ? (t.total > 0 ? ['consolidated'] : []) : (['ca', 'ff'] as InvoiceKind[]).filter((k) => t[k as ServiceKey].total > 0);
  const liveArrangement = live.length ? (live[0].kind === 'consolidated' ? 'consolidated' : 'separate') : null;
  const changed = liveArrangement !== null && liveArrangement !== draft.arrangement;
  const taken: string[] = [];
  return kinds.map((kind) => {
    const sec = kind === 'consolidated' ? { total: t.total, serviceAmount: t.ca.serviceAmount + t.ff.serviceAmount, salesTax: t.ca.salesTax + t.ff.salesTax } : t[kind as ServiceKey];
    const same = !changed ? live.find((i) => i.kind === kind) : undefined;
    const number = same ? same.number : newInvoiceNumber(db, taken);
    taken.push(number);
    return { kind, number, amount: sec.total, serviceAmount: sec.serviceAmount, salesTax: sec.salesTax, isNew: !same, replaces: changed ? live.map((i) => i.number) : undefined };
  });
}

/** Same numbers, current amounts (the plan's numbers are drawn once; amounts follow the draft). */
export function refreshPlan(plan: PlannedInvoice[], d: Pick<Billing, 'lines' | 'tax' | 'exchangeRate'>): PlannedInvoice[] {
  const t = billingTotals(d);
  return plan.map((p) => {
    const sec = p.kind === 'consolidated' ? { total: t.total, serviceAmount: t.ca.serviceAmount + t.ff.serviceAmount, salesTax: t.ca.salesTax + t.ff.salesTax } : t[p.kind as ServiceKey];
    return { ...p, amount: sec.total, serviceAmount: sec.serviceAmount, salesTax: sec.salesTax };
  });
}

/* ---------- Ledger figures ---------- */
export function orderBalance(db: DB, orderId: string) {
  const billed = db.ledger.filter((e) => e.orderId === orderId && e.kind !== 'payment').reduce((s, e) => s + e.debit - e.credit, 0);
  const received = db.payments.reduce((s, p) => s + p.allocations.filter((a) => a.orderId === orderId).reduce((x, a) => x + a.amount, 0), 0);
  return { billed: round2(billed), received: round2(received), outstanding: round2(billed - received) };
}
export function shipperBalance(db: DB, kind: string, id: string) {
  const entries = db.ledger.filter((e) => e.shipperKind === kind && e.shipperId === id);
  const pays = db.payments.filter((p) => p.shipperKind === kind && p.shipperId === id);
  const orderIds = Array.from(new Set(entries.filter((e) => e.orderId && e.kind !== 'expense' && e.kind !== 'discount').map((e) => e.orderId!)));
  const orders = orderIds.map((oid) => ({ orderId: oid, ...orderBalance(db, oid) }));
  const billed = orders.reduce((s, o) => s + o.billed, 0);
  const paid = pays.reduce((s, p) => s + p.amount, 0);
  const allocated = pays.reduce((s, p) => s + p.allocations.reduce((x, a) => x + a.amount, 0), 0);
  // Additional Entry: additional expenses add to, discounts reduce, the shipper-level receivable (not allocated to orders).
  const expenses = entries.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.debit, 0);
  const discounts = entries.filter((e) => e.kind === 'discount').reduce((s, e) => s + e.credit, 0);
  const orderOutstanding = orders.reduce((s, o) => s + Math.max(o.outstanding, 0), 0);
  const raw = orderOutstanding + expenses - discounts;
  const outstanding = Math.max(raw, 0);
  const advance = round2(paid - allocated + Math.max(-raw, 0));
  const lastPayment = pays.map((p) => p.date).sort().pop();
  const settledDates = orders.filter((o) => o.billed > 0 && o.outstanding <= 0).map((o) => lastAllocationDate(db, o.orderId)).filter(Boolean) as string[];
  return {
    entries, payments: pays, orders, billed: round2(billed), received: round2(paid), advance, outstanding: round2(outstanding),
    orderOutstanding: round2(orderOutstanding), expenses: round2(expenses), discounts: round2(discounts),
    net: round2(outstanding - advance), unpaid: orders.filter((o) => o.outstanding > 0).length, lastPayment, lastSettled: settledDates.sort().pop(),
  };
}
function lastAllocationDate(db: DB, orderId: string) {
  return db.payments.filter((p) => p.allocations.some((a) => a.orderId === orderId)).map((p) => p.date).sort().pop();
}
export const payStatus = (o: { billed: number; outstanding: number; received: number }) =>
  o.outstanding <= 0 && o.billed > 0 ? { status: 'paid', label: 'Paid' } : o.received > 0 ? { status: 'pending', label: 'Partly paid', tone: 'info' } : { status: 'pending', label: 'Unpaid', tone: 'warning' };

export const ledgerEntry = (o: Order, e: Omit<LedgerEntry, 'id' | 'shipperKind' | 'shipperId' | 'orderId'>, id: string): LedgerEntry => ({ id, shipperKind: o.shipperKind, shipperId: o.shipperId, orderId: o.id, ...e });

/* ---------- Formatting ---------- */
export const money = (n: number | null | undefined, cur = 'PKR') => (n === null || n === undefined ? '—' : `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function under1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const rest = r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : '');
  return [h ? ONES[h] + ' Hundred' : '', rest].filter(Boolean).join(' ');
}
/** "Pak Rupees One Hundred Thousand Only" (international grouping). */
export function amountInWords(n: number): string {
  const rupees = Math.floor(Math.abs(n));
  const paisa = Math.round((Math.abs(n) - rupees) * 100);
  const parts: string[] = [];
  const scales: [number, string][] = [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand'], [1, '']];
  let left = rupees;
  scales.forEach(([v, name]) => { const q = Math.floor(left / v); if (q) { parts.push(under1000(q) + (name ? ' ' + name : '')); left -= q * v; } });
  const words = parts.length ? parts.join(' ') : 'Zero';
  return `Pak Rupees ${words}${paisa ? ` and ${under1000(paisa)} Paisa` : ''} Only`;
}
