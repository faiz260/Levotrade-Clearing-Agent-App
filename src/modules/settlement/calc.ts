import type { DB, LedgerEntry } from '../../store/types';
import { SETTLE } from '../../app/nav';
import { round2, shipperBalance } from '../billing/calc';
import { parseRef, shipperRef, shipperView } from '../orders/logic';

/* Settlement Management (FR-11): pure figures shared by the settlement pages. */

export const SETTLEMENTS = `${SETTLE}/settlements`;
/** Additional Entry (FR-11-UC-06): additional expenses and discounts. Opened from the Shipper's Ledger. */
export const ADDITIONAL = `${SETTLE}/additional-entries`;
export const CARRIER_LEDGER = `${SETTLE}/carrier-service-ledger`;

export type Category = 'shipper' | 'carrier' | 'ff';
export const CATEGORY_LABEL: Record<Category, string> = {
  shipper: 'Receive from Shipper',
  carrier: 'Pay to Carrier Service Provider',
  ff: 'Pay to Freight Forwarder',
};
export const PAYMENT_TYPES = ['Cash', 'Cheque', 'Bank Transfer', 'Online (IBFT / RAAST)'];
/** Older receipts used "Bank transfer"; show them with the current label. */
export const payType = (m: string) => (m === 'Bank transfer' ? 'Bank Transfer' : m);

/** DD-MM-YYYY (FR-11 ledgers, Additional Entry and the Master Invoice). */
export function dmy(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  if (isNaN(d.getTime())) return iso;
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}
export const isoDay = (iso: string) => iso.slice(0, 10);

/* ---------- IDs ---------- */
export const nextSettlementId = (db: DB) => `STL-${String((db.counters.receiptSeq || 0) + 1).padStart(6, '0')}`;
/** AE-RRRR-MMDD, unique. */
export function newEntryId(db: DB, date: string) {
  const d = new Date(date + 'T00:00:00');
  const mmdd = String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const used = new Set(db.adjustments.map((a) => a.entryId));
  let id = '';
  do id = `AE-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}-${mmdd}`; while (used.has(id));
  return id;
}

/* ---------- One listing for both kinds of settlement ---------- */
export interface SettlementRow {
  id: string; receiptNo: string; category: Category; party: string; partyRef: string; partyKind?: 'LC' | 'NLC';
  date: string; amount: number; method: string; bank: string; reference: string; attachment?: { name: string; size: number } | null;
  createdAt: string;
}
export function settlementRows(db: DB): SettlementRow[] {
  const ship = db.payments.map((p) => ({
    id: p.id, receiptNo: p.receiptNo, category: 'shipper' as Category, party: shipperView(db, p.shipperKind, p.shipperId)?.name || '—', partyRef: shipperRef(p.shipperKind, p.shipperId), partyKind: p.shipperKind,
    date: p.date, amount: p.amount, method: payType(p.method), bank: p.bank, reference: p.reference, attachment: p.attachment, createdAt: p.createdAt,
  }));
  const car = (db.carrierPayments || []).map((p) => ({
    id: p.id, receiptNo: p.receiptNo, category: 'carrier' as Category, party: db.companies.find((c) => c.id === p.companyId)?.name || '—', partyRef: p.companyId,
    date: p.date, amount: p.amount, method: payType(p.method), bank: p.bank, reference: p.reference, attachment: p.attachment, createdAt: p.createdAt,
  }));
  return [...ship, ...car].sort((a, b) => b.date.localeCompare(a.date) || b.receiptNo.localeCompare(a.receiptNo));
}

/* ---------- Carrier Service Provider ledger ---------- */
/** Outsourced providers only (Owned providers are excluded). */
export const outsourced = (db: DB) => db.companies.filter((c) => !c.owned);
/** Carrier Service ID: CSP-001 in the order providers were added. */
export function carrierCode(db: DB, id: string) {
  const i = [...db.companies].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).findIndex((c) => c.id === id);
  return `CSP-${String(i + 1).padStart(3, '0')}`;
}

export interface Txn { id: string; date: string; ref: string; type: string; tone: 'debit' | 'credit'; description: string; debit: number; credit: number; kind?: 'LC' | 'NLC'; href?: string }

/** Expenses (credit, from posted billing, Actual Paid) and payments (debit) for one provider.
 *  An order's carrier cost is split across its containers, so each provider carries only its own containers. */
export function carrierTxns(db: DB, companyId: string): Txn[] {
  const out: Txn[] = [];
  db.billings.filter((b) => b.status === 'submitted' && b.postedCarrierCost > 0).forEach((b) => {
    const o = db.orders.find((x) => x.id === b.orderId);
    if (!o || !o.containers.length) return;
    const mine = o.containers.filter((c) => c.companyId === companyId);
    if (!mine.length) return;
    const amount = round2((b.postedCarrierCost * mine.length) / o.containers.length);
    out.push({
      id: `ex-${b.id}`, date: b.submittedAt || b.updatedAt, ref: o.orderId, type: 'Carrier Expense', tone: 'credit',
      description: `${mine.map((c) => c.containerNo).join(', ')} · ${o.destinationPort}, ${o.destinationCountry}`, debit: 0, credit: amount, href: `/order-billings/${o.id}`,
    });
  });
  (db.carrierPayments || []).filter((p) => p.companyId === companyId).forEach((p) => {
    out.push({ id: p.id, date: `${p.date}T${p.createdAt.slice(11)}`, ref: p.receiptNo, type: 'Settlement', tone: 'debit', description: `Payment · ${payType(p.method)}${p.reference ? ` · ${p.reference}` : ''}`, debit: p.amount, credit: 0 });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/** Positive = payable to the provider; negative = advance paid. */
export function carrierBalance(db: DB, companyId: string) {
  const t = carrierTxns(db, companyId);
  const expense = round2(t.reduce((s, x) => s + x.credit, 0));
  const paid = round2(t.reduce((s, x) => s + x.debit, 0));
  const bal = round2(expense - paid);
  return { expense, paid, payable: Math.max(bal, 0), advance: Math.max(-bal, 0), balance: bal, count: t.length, last: t.map((x) => x.date).pop() };
}

/* ---------- Shipper ledger transactions (FR-11-UC-04) ---------- */
export function shipperTxns(db: DB, kind: 'LC' | 'NLC', id: string): Txn[] {
  return db.ledger.filter((e) => e.shipperKind === kind && e.shipperId === id).map((e: LedgerEntry) => {
    const o = e.orderId ? db.orders.find((x) => x.id === e.orderId) : null;
    if (e.kind === 'invoice' || e.kind === 'adjustment') {
      const desc = o ? `${o.containers.map((c) => c.containerNo).join(', ') || 'No containers'} · ${o.destinationPort}, ${o.destinationCountry}` : e.description;
      return { id: e.id, date: e.date, ref: o?.orderId || e.ref, type: e.credit > 0 ? 'Order Credit' : 'Order Debit', tone: (e.credit > 0 ? 'credit' : 'debit') as Txn['tone'], description: `${desc} · ${e.kind === 'invoice' ? e.description : e.description.replace('Billing revised', 'Billing revision')} ${e.ref}`, debit: e.debit, credit: e.credit, kind, href: o ? `/order-billings/${o.id}?tab=invoices` : undefined };
    }
    if (e.kind === 'payment') return { id: e.id, date: e.date, ref: e.ref, type: 'Settlement Credit', tone: 'credit' as const, description: e.description.replace('Bank transfer', 'Bank Transfer'), debit: 0, credit: e.credit, kind };
    return { id: e.id, date: e.date, ref: e.ref, type: e.kind === 'expense' ? 'Additional Expense' : 'Discount', tone: (e.kind === 'expense' ? 'debit' : 'credit') as Txn['tone'], description: e.description, debit: e.debit, credit: e.credit, kind };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

/** Applies a From / To filter: the opening balance comes from everything before From, so balances stay true. */
export function withRunning(txns: Txn[], from: string, to: string, sign: 1 | -1 = 1) {
  const net = (t: Txn) => sign * (t.debit - t.credit);
  const before = from ? txns.filter((t) => isoDay(t.date) < from) : [];
  const opening = round2(before.reduce((s, t) => s + net(t), 0));
  let run = opening;
  const rows = txns.filter((t) => (!from || isoDay(t.date) >= from) && (!to || isoDay(t.date) <= to)).map((t) => { run = round2(run + net(t)); return { ...t, balance: run }; });
  return { opening, closing: run, rows };
}

/* ---------- Payment reminders (FR-11-UC-07) ---------- */
export const DEFAULT_INTERVAL = 3;
export function reminderSetting(db: DB, ref: string) {
  return db.reminderSettings?.[ref] || { enabled: false, interval: DEFAULT_INTERVAL };
}
/** Unsettled orders and net dues at this moment. */
export function duesFor(db: DB, ref: string) {
  const p = parseRef(ref);
  if (!p) return { net: 0, orders: 0, first: '' };
  const b = shipperBalance(db, p.kind, p.id);
  const unpaid = b.orders.filter((o) => o.outstanding > 0).map((o) => o.orderId);
  const first = db.billings.filter((x) => unpaid.includes(x.orderId)).flatMap((x) => x.invoices.map((i) => i.issuedAt)).sort()[0] || '';
  return { net: Math.max(round2(b.outstanding - b.advance), 0), orders: unpaid.length, first };
}
/** Next automatic reminder: interval after the last automatic one, or after the oldest unpaid bill. */
export function nextReminder(db: DB, ref: string, s = reminderSetting(db, ref)): string | null {
  if (!s.enabled) return null;
  const d = duesFor(db, ref);
  if (d.net <= 0) return null;
  const base = s.lastAuto || d.first;
  if (!base) return null;
  const t = new Date(base);
  t.setDate(t.getDate() + Math.max(1, s.interval || DEFAULT_INTERVAL));
  return t.toISOString();
}
export function shipperEmail(db: DB, ref: string) {
  const p = parseRef(ref);
  if (!p) return '';
  return (p.kind === 'LC' ? db.lcShippers.find((x) => x.id === p.id)?.email : db.shippers.find((x) => x.id === p.id)?.email) || '';
}
