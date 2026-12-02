import { getDb, mutate } from '../../store/db';
import type { AdditionalEntry, CarrierPayment, LedgerEntry, Payment, ReminderLog, StoredFile } from '../../store/types';
import { CURRENT_USER } from '../../store/constants';
import { addActivity } from '../../engine/records';
import { uid } from '../../lib/format';
import { allocate } from '../billing/actions';
import { money } from '../billing/calc';
import { shipperRef, shipperView } from '../orders/logic';
import { carrierBalance, duesFor, newEntryId, nextReminder, nextSettlementId, payType, reminderSetting, shipperEmail } from './calc';

export interface SettlementInput { date: string; amount: number; method: string; bank: string; reference: string; notes: string; attachment: StoredFile | null; how?: string }

const stamp = (date: string, now: string) => `${date}T${now.slice(11)}`;
let busy = false;
/** Guards against a double submit creating two settlements or two ledger postings. */
function once<T>(fn: () => T): T | null {
  if (busy) return null;
  busy = true;
  try { return fn(); } finally { setTimeout(() => { busy = false; }, 300); }
}

/* ---------- Receive from Shipper (keeps the receipt and allocation behaviour) ---------- */
export function receiveFromShipper(kind: 'LC' | 'NLC', id: string, p: SettlementInput) {
  return once(() => {
    const db = getDb();
    const how = p.how || 'oldest';
    const { allocations, advance } = allocate(db, kind, id, p.amount, how);
    const seq = (db.counters.receiptSeq || 0) + 1;
    const receiptNo = nextSettlementId(db);
    const now = new Date().toISOString();
    const pay: Payment = { id: uid('pm'), receiptNo, shipperKind: kind, shipperId: id, date: p.date, amount: p.amount, method: p.method, bank: p.bank, reference: p.reference, notes: p.notes, allocations, how, attachment: p.attachment, createdAt: now, createdBy: CURRENT_USER.name };
    const entry: LedgerEntry = {
      id: uid('le'), shipperKind: kind, shipperId: id, orderId: allocations.length === 1 ? allocations[0].orderId : undefined,
      date: stamp(p.date, now), kind: 'payment', ref: receiptNo, description: `${allocations.length ? 'Payment received' : 'Advance received'} · ${payType(p.method)}`, debit: 0, credit: p.amount,
    };
    mutate((x) => { x.payments = [pay, ...x.payments]; x.ledger = [...x.ledger, entry]; x.counters = { ...x.counters, receiptSeq: seq }; });
    const codes = allocations.map((a) => db.orders.find((o) => o.id === a.orderId)?.orderId).join(', ');
    addActivity({ module: 'settlement', recordId: shipperRef(kind, id), action: 'created', text: `recorded ${receiptNo} · ${money(p.amount)}${codes ? ` against ${codes}` : ''}${advance > 0 ? ` (${money(advance)} kept as advance)` : ''}` });
    return { receiptNo, allocations, advance };
  });
}

/** Edit: amount, payment type, cheque no., date and attachment. The payment is re-applied the same way. */
export function editShipperSettlement(payId: string, p: SettlementInput) {
  return once(() => {
    const db = getDb();
    const old = db.payments.find((x) => x.id === payId)!;
    const without = { ...db, payments: db.payments.filter((x) => x.id !== payId) };
    const { allocations, advance } = allocate(without, old.shipperKind, old.shipperId, p.amount, old.how || 'oldest');
    const now = new Date().toISOString();
    const next: Payment = { ...old, date: p.date, amount: p.amount, method: p.method, bank: p.bank, reference: p.reference, notes: p.notes, attachment: p.attachment, allocations, updatedAt: now, updatedBy: CURRENT_USER.name };
    mutate((x) => {
      x.payments = x.payments.map((r) => (r.id === payId ? next : r));
      x.ledger = x.ledger.map((e) => (e.kind === 'payment' && e.ref === old.receiptNo
        ? { ...e, date: stamp(p.date, e.date), credit: p.amount, orderId: allocations.length === 1 ? allocations[0].orderId : undefined, description: `${allocations.length ? 'Payment received' : 'Advance received'} · ${payType(p.method)}` }
        : e));
    });
    addActivity({ module: 'settlement', recordId: shipperRef(old.shipperKind, old.shipperId), action: 'updated', text: `edited ${old.receiptNo}`, changes: changes(old, p) });
    return { receiptNo: old.receiptNo, advance };
  });
}

/* ---------- Pay to Carrier Service Provider ---------- */
export function payCarrier(companyId: string, p: SettlementInput) {
  return once(() => {
    const db = getDb();
    const before = carrierBalance(db, companyId);
    const seq = (db.counters.receiptSeq || 0) + 1;
    const receiptNo = nextSettlementId(db);
    const now = new Date().toISOString();
    const rec: CarrierPayment = { id: uid('cp'), receiptNo, companyId, date: p.date, amount: p.amount, method: p.method, bank: p.bank, reference: p.reference, notes: p.notes, attachment: p.attachment, createdAt: now, createdBy: CURRENT_USER.name };
    mutate((x) => { x.carrierPayments = [rec, ...(x.carrierPayments || [])]; x.counters = { ...x.counters, receiptSeq: seq }; });
    const advance = Math.max(p.amount - before.payable, 0);
    const name = db.companies.find((c) => c.id === companyId)?.name;
    addActivity({ module: 'settlement', recordId: receiptNo, action: 'created', text: `paid ${receiptNo} · ${money(p.amount)} to ${name}${advance > 0 ? ` (${money(advance)} as advance paid)` : ''}` });
    return { receiptNo, advance };
  });
}
export function editCarrierPayment(id: string, p: SettlementInput) {
  return once(() => {
    const old = getDb().carrierPayments.find((x) => x.id === id)!;
    const now = new Date().toISOString();
    mutate((x) => { x.carrierPayments = x.carrierPayments.map((r) => (r.id === id ? { ...r, date: p.date, amount: p.amount, method: p.method, bank: p.bank, reference: p.reference, notes: p.notes, attachment: p.attachment, updatedAt: now, updatedBy: CURRENT_USER.name } : r)); });
    addActivity({ module: 'settlement', recordId: old.receiptNo, action: 'updated', text: `edited ${old.receiptNo}`, changes: changes(old, p) });
    return { receiptNo: old.receiptNo, advance: 0 };
  });
}

function changes(old: { amount: number; method: string; date: string; reference: string }, p: SettlementInput) {
  const c: { field: string; from?: string; to?: string }[] = [];
  if (old.amount !== p.amount) c.push({ field: 'Amount', from: money(old.amount), to: money(p.amount) });
  if (payType(old.method) !== p.method) c.push({ field: 'Payment Type', from: payType(old.method), to: p.method });
  if (old.date !== p.date) c.push({ field: 'Date', from: old.date, to: p.date });
  if ((old.reference || '') !== (p.reference || '')) c.push({ field: 'Cheque / Reference', from: old.reference || '—', to: p.reference || '—' });
  return c.length ? c : undefined;
}

/* ---------- Additional Entry: Additional Expense / Discount (FR-11-UC-06) ---------- */
export function addEntry(e: Omit<AdditionalEntry, 'id' | 'entryId' | 'createdAt' | 'createdBy'>) {
  return once(() => {
    const db = getDb();
    const entryId = newEntryId(db, e.date);
    const now = new Date().toISOString();
    const rec: AdditionalEntry = { ...e, id: uid('ae'), entryId, createdAt: now, createdBy: CURRENT_USER.name };
    const led: LedgerEntry = {
      id: uid('le'), shipperKind: e.shipperKind, shipperId: e.shipperId, date: stamp(e.date, now), kind: e.type, ref: entryId,
      description: e.type === 'expense' ? `Additional expense · ${e.head}` : `Discount · ${e.head}`, debit: e.type === 'expense' ? e.amount : 0, credit: e.type === 'discount' ? e.amount : 0,
    };
    mutate((x) => { x.adjustments = [rec, ...(x.adjustments || [])]; x.ledger = [...x.ledger, led]; });
    const name = shipperView(db, e.shipperKind, e.shipperId)?.name;
    addActivity({ module: 'settlement', recordId: shipperRef(e.shipperKind, e.shipperId), action: 'created', text: `added ${e.type === 'expense' ? 'additional expense' : 'discount'} ${entryId} · ${e.head} · ${money(e.amount)} for ${name}` });
    return { entryId };
  });
}

/* ---------- Payment reminders (FR-11-UC-07) ---------- */
export function saveReminderSetting(ref: string, enabled: boolean, interval: number) {
  const old = reminderSetting(getDb(), ref);
  mutate((x) => { x.reminderSettings = { ...(x.reminderSettings || {}), [ref]: { ...old, enabled, interval } }; });
  addActivity({ module: 'settlement', recordId: ref, action: 'updated', text: 'updated payment reminder settings', changes: [
    ...(old.enabled !== enabled ? [{ field: 'Automatic Reminders', from: old.enabled ? 'On' : 'Off', to: enabled ? 'On' : 'Off' }] : []),
    ...(old.interval !== interval ? [{ field: 'Interval (Days)', from: String(old.interval), to: String(interval) }] : []),
  ] });
}

function log(ref: string, type: ReminderLog['type'], sender: string): ReminderLog {
  const db = getDb();
  const to = shipperEmail(db, ref);
  const d = duesFor(db, ref);
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to);
  const rec: ReminderLog = { id: uid('rm'), shipper: ref, to: to || '—', at: new Date().toISOString(), type, sender, result: ok ? 'sent' : 'failed', amount: d.net, orders: d.orders, note: ok ? undefined : 'No valid email address on the shipper profile' };
  mutate((x) => { x.reminders = [rec, ...(x.reminders || [])]; });
  return rec;
}
/** Send Reminder Now: doesn't change the automatic schedule. */
export function sendReminderNow(ref: string) {
  const r = log(ref, 'manual', CURRENT_USER.name);
  addActivity({ module: 'settlement', recordId: ref, action: 'email', text: r.result === 'sent' ? `sent a payment reminder to ${r.to} (${money(r.amount)}, ${r.orders} order${r.orders === 1 ? '' : 's'}) with the Master Invoice` : 'tried to send a payment reminder: no valid email address' });
  return r;
}
/** Runs due automatic reminders (in the prototype: whenever a ledger page opens). One per due occurrence. */
export function runDueReminders() {
  const db = getDb();
  const now = new Date().toISOString();
  Object.keys(db.reminderSettings || {}).forEach((ref) => {
    const s = reminderSetting(db, ref);
    const due = nextReminder(db, ref, s);
    if (!due || due > now || s.failedKey === due) return;
    const r = log(ref, 'automatic', 'System');
    mutate((x) => { x.reminderSettings = { ...x.reminderSettings, [ref]: r.result === 'sent' ? { ...s, lastAuto: r.at, failedKey: undefined } : { ...s, failedKey: due } }; });
  });
}
