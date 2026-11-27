import { getDb, mutate } from '../../store/db';
import type { Billing, DB, Invoice, LedgerEntry, Order, Payment } from '../../store/types';
import { blankLines } from '../../store/billingRef';
import { CURRENT_USER } from '../../store/constants';
import { addActivity } from '../../engine/records';
import { uid } from '../../lib/format';
import { billingTotals, money, orderBalance, planInvoices, round2, type PlannedInvoice } from './calc';
import { stageOf, orderShipper, shipperRef } from '../orders/logic';

export const BILLINGS = '/order-billings';
export const LEDGER = '/settlement-management/shipper-ledger';

export type BillingStatus = 'not_started' | 'draft' | 'submitted';
export const BILLING_STATUS: Record<BillingStatus, { status: string; label: string; tone?: string }> = {
  not_started: { status: 'pending', label: 'Not started', tone: 'neutral' },
  draft: { status: 'draft', label: 'Draft' },
  submitted: { status: 'active', label: 'Submitted', tone: 'success' },
};
export const hasCa = (o: Order) => o.serviceTypes.includes('Clearance Agent');
export const hasFf = (o: Order) => o.serviceTypes.includes('Freight Forwarding');

export const billingFor = (db: DB, orderId: string) => db.billings.find((b) => b.orderId === orderId);
export const billingStatus = (db: DB, o: Order): BillingStatus => {
  const b = billingFor(db, o.id);
  return b ? (b.status === 'submitted' ? 'submitted' : 'draft') : 'not_started';
};
/** Orders that can be billed: active and at Invoice Charges, or already completed. */
export const billableOrders = (db: DB) => db.orders.filter((o) => o.status === 'active' && (stageOf(o) === 'invoice' || stageOf(o) === 'completed'));
export const canBill = (o: Order) => o.status === 'active' && (stageOf(o) === 'invoice' || stageOf(o) === 'completed');
export const billingBlockedReason = (o: Order) =>
  o.status !== 'active' ? 'Activate this order first' : o.shipperKind === 'LC' && stageOf(o) === 'gd' ? 'Add GD info and wait for the exporter’s weights first' : 'Finish booking, tracking and vessel info first';

/** A fresh billing: only the heads of the order's services, Same as paid checked. */
export function newBilling(o: Order): Billing {
  const keep = (s: string) => (s === 'ca' ? hasCa(o) : hasFf(o));
  return {
    id: uid('bl'), orderId: o.id, status: 'draft', lines: blankLines().filter((l) => keep(l.service)),
    tax: { ca: { serviceAmount: null, salesTax: null }, ff: { serviceAmount: null, salesTax: null } },
    arrangement: 'consolidated', exchangeRate: null, rateDate: '', invoices: [], postedTotal: 0, postedCarrierCost: 0,
    updatedAt: new Date().toISOString(), updatedBy: CURRENT_USER.name,
  };
}

export type Draft = Pick<Billing, 'lines' | 'tax' | 'arrangement' | 'exchangeRate' | 'rateDate'>;
const pickDraft = (d: Draft): Draft => ({ lines: d.lines, tax: d.tax, arrangement: d.arrangement, exchangeRate: d.exchangeRate, rateDate: d.rateDate });

function upsert(db: DB, b: Billing) {
  db.billings = db.billings.some((x) => x.id === b.id) ? db.billings.map((x) => (x.id === b.id ? b : x)) : [b, ...db.billings];
}

export function saveDraft(o: Order, base: Billing, d: Draft) {
  const b: Billing = { ...base, ...pickDraft(d), status: 'draft', updatedAt: new Date().toISOString(), updatedBy: CURRENT_USER.name };
  mutate((db) => upsert(db, b));
  addActivity({ module: 'billing', recordId: o.id, action: 'updated', text: `saved billing for ${o.orderId} as draft (${money(billingTotals(d).total)})` });
}

/** What a submission will do: the invoices it issues and the net ledger change. */
export function previewSubmit(db: DB, base: Billing, d: Draft) {
  const plan = planInvoices(db, base, d);
  const t = billingTotals(d);
  const delta = round2(t.total - base.postedTotal);
  const changed = base.invoices.some((i) => i.status === 'current') && plan.some((p) => p.replaces?.length);
  return { plan, totals: t, delta, changed, first: base.status !== 'submitted' };
}

export function submitBilling(o: Order, base: Billing, d: Draft, plan: PlannedInvoice[]) {
  const db = getDb();
  const now = new Date().toISOString();
  const t = billingTotals(d);
  const snapshot = { lines: d.lines, tax: d.tax, exchangeRate: d.exchangeRate, rateDate: d.rateDate };
  const live = base.invoices.filter((i) => i.status === 'current');
  const changed = plan.some((p) => p.replaces?.length);
  const planned = new Set(plan.map((p) => p.number));
  const consolidatedNo = plan.find((p) => p.kind === 'consolidated')?.number;

  // Invoices: keep the numbers (amounts and snapshot updated), issue new ones, mark the rest Replaced.
  const invoices: Invoice[] = base.invoices.map((i) => {
    if (i.status !== 'current') return i;
    const keep = plan.find((p) => p.number === i.number);
    if (keep) return { ...i, amount: keep.amount, serviceAmount: keep.serviceAmount, salesTax: keep.salesTax, snapshot };
    return { ...i, status: 'replaced', replacedBy: changed ? (consolidatedNo || plan.map((p) => p.number).join(', ')) : undefined };
  });
  plan.filter((p) => p.isNew).forEach((p) => invoices.push({ number: p.number, kind: p.kind, issuedAt: now, amount: p.amount, serviceAmount: p.serviceAmount, salesTax: p.salesTax, status: 'current', snapshot }));

  // Ledger: post only the net change.
  const entries: Omit<LedgerEntry, 'id' | 'shipperKind' | 'shipperId' | 'orderId'>[] = [];
  const label = (k: string) => (k === 'consolidated' ? 'Consolidated Sales Invoice' : k === 'ca' ? 'Clearance Agent Invoice' : 'Freight Forwarder Invoice');
  if (changed) {
    const delta = round2(t.total - base.postedTotal);
    if (delta !== 0) entries.push({ date: now, kind: 'adjustment', ref: plan.map((p) => p.number).join(', '), description: `Billing revised · ${delta > 0 ? 'increase' : 'decrease'}`, debit: Math.max(delta, 0), credit: Math.max(-delta, 0) });
  } else {
    plan.forEach((p) => {
      const prev = live.find((i) => i.number === p.number)?.amount || 0;
      if (p.isNew) entries.push({ date: now, kind: 'invoice', ref: p.number, description: label(p.kind), debit: p.amount, credit: 0 });
      else if (round2(p.amount - prev) !== 0) {
        const dd = round2(p.amount - prev);
        entries.push({ date: now, kind: 'adjustment', ref: p.number, description: `Billing revised · ${dd > 0 ? 'increase' : 'decrease'}`, debit: Math.max(dd, 0), credit: Math.max(-dd, 0) });
      }
    });
    live.filter((i) => !planned.has(i.number)).forEach((i) => entries.push({ date: now, kind: 'adjustment', ref: i.number, description: `${label(i.kind)} withdrawn`, debit: 0, credit: i.amount }));
  }

  const b: Billing = { ...base, ...pickDraft(d), status: 'submitted', invoices, postedTotal: t.total, postedCarrierCost: t.carrier, submittedAt: base.submittedAt || now, updatedAt: now, updatedBy: CURRENT_USER.name };
  mutate((x) => {
    upsert(x, b);
    x.ledger = [...x.ledger, ...entries.map((e, i) => ({ id: uid('le') + i, shipperKind: o.shipperKind, shipperId: o.shipperId, orderId: o.id, ...e }))];
    x.orders = x.orders.map((r) => (r.id === o.id ? { ...r, billed: true, updatedAt: now, updatedBy: CURRENT_USER.name } : r));
  });
  const nums = plan.map((p) => p.number).join(' and ');
  const firstTime = base.status !== 'submitted';
  addActivity({
    module: 'billing', recordId: o.id, action: 'updated',
    text: firstTime
      ? `submitted billing${o.shipperKind === 'LC' ? ' to the exporter' : ''}: ${nums} (${money(t.total)})`
      : changed ? `changed the invoice arrangement: ${nums} replaces ${live.map((i) => i.number).join(' and ')}` : `submitted billing changes for ${nums} (${money(t.total)})`,
    changes: firstTime ? [{ field: 'Status', from: 'Invoice Charges', to: 'Completed' }] : changed ? [{ field: 'Arrangement', from: base.arrangement === 'consolidated' ? 'Consolidated' : 'Separate', to: d.arrangement === 'consolidated' ? 'Consolidated' : 'Separate' }] : [{ field: 'Billed', from: money(base.postedTotal), to: money(t.total) }],
  });
  if (firstTime) addActivity({ module: 'orders', recordId: o.id, action: 'updated', text: `billing submitted (${nums})`, changes: [{ field: 'Status', from: 'Invoice Charges', to: 'Completed' }] });
  return { delta: round2(t.total - base.postedTotal), numbers: plan.map((p) => p.number), shipper: orderShipper(db, o)?.name };
}

/* ---------- Payments ---------- */
export type Allocation = 'oldest' | 'advance' | string;
/** Splits a payment across the shipper's unpaid orders. Whatever is left becomes an advance. */
export function allocate(db: DB, kind: string, id: string, amount: number, how: Allocation) {
  const orders = unpaidOrders(db, kind, id);
  const out: { orderId: string; amount: number }[] = [];
  let left = round2(amount);
  const list = how === 'advance' ? [] : how === 'oldest' ? orders : orders.filter((o) => o.orderId === how);
  list.forEach((o) => { if (left <= 0) return; const a = Math.min(left, o.outstanding); if (a > 0) { out.push({ orderId: o.orderId, amount: round2(a) }); left = round2(left - a); } });
  return { allocations: out, advance: left };
}
/** The shipper's orders with an amount outstanding, oldest invoice first. */
export function unpaidOrders(db: DB, kind: string, id: string) {
  return db.billings
    .filter((b) => b.status === 'submitted')
    .map((b) => ({ b, o: db.orders.find((o) => o.id === b.orderId)! }))
    .filter(({ o }) => o && o.shipperKind === kind && o.shipperId === id)
    .map(({ b, o }) => ({ orderId: o.id, code: o.orderId, first: b.invoices.map((i) => i.issuedAt).sort()[0] || b.submittedAt || '', ...orderBalance(db, o.id) }))
    .filter((x) => x.outstanding > 0)
    .sort((a, b) => a.first.localeCompare(b.first));
}

export function recordPayment(kind: 'LC' | 'NLC', id: string, p: { date: string; amount: number; method: string; bank: string; reference: string; notes: string; how: Allocation }) {
  const db = getDb();
  const { allocations, advance } = allocate(db, kind, id, p.amount, p.how);
  const seq = (db.counters.receiptSeq || 0) + 1;
  const receiptNo = `RCPT-${String(seq).padStart(6, '0')}`;
  const now = new Date().toISOString();
  const pay: Payment = { id: uid('pm'), receiptNo, shipperKind: kind, shipperId: id, date: p.date, amount: p.amount, method: p.method, bank: p.bank, reference: p.reference, notes: p.notes, allocations, createdAt: now, createdBy: CURRENT_USER.name };
  const entry: LedgerEntry = {
    id: uid('le'), shipperKind: kind, shipperId: id, orderId: allocations.length === 1 ? allocations[0].orderId : undefined,
    date: `${p.date}T${now.slice(11)}`, kind: 'payment', ref: receiptNo, description: `${allocations.length ? 'Payment received' : 'Advance received'} · ${p.method}`, debit: 0, credit: p.amount,
  };
  mutate((x) => {
    x.payments = [pay, ...x.payments];
    x.ledger = [...x.ledger, entry];
    x.counters = { ...x.counters, receiptSeq: seq };
  });
  const codes = allocations.map((a) => db.orders.find((o) => o.id === a.orderId)?.orderId).join(', ');
  addActivity({ module: 'settlement', recordId: shipperRef(kind, id), action: 'created', text: `recorded ${receiptNo} · ${money(p.amount)}${codes ? ` against ${codes}` : ''}${advance > 0 ? ` (${money(advance)} kept as advance)` : ''}` });
  return { receiptNo, allocations, advance };
}
