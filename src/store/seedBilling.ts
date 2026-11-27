import type { Activity, Billing, ChargeLine, Invoice, LedgerEntry, Order, Payment, ServiceTax } from './types';
import { blankLines } from './billingRef';
import { billingTotals } from '../modules/billing/calc';

/* Seeded billing, ledger and payments (FR-09 / FR-10). Figures follow the BRD worked example for OD-MJS-1911-000001. */

const iso = (m: number, d: number, h = 11, min = 0) => new Date(2026, m - 1, d, h, min).toISOString();
const day = (m: number, d: number) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const ACC = 'Ayesha Khan';

type Fill = Record<string, number | [paid: number, bill: number]>;
function lines(fill: Fill): ChargeLine[] {
  return blankLines().map((l) => {
    const v = fill[l.head];
    if (v === undefined) return l;
    return Array.isArray(v) ? { ...l, actualPaid: v[0], same: false, billToShipper: v[1] } : { ...l, actualPaid: v, billToShipper: null };
  });
}
const tax = (ca: [number, number] | null, ff: [number, number] | null): Record<'ca' | 'ff', ServiceTax> => ({
  ca: { serviceAmount: ca ? ca[0] : null, salesTax: ca ? ca[1] : null },
  ff: { serviceAmount: ff ? ff[0] : null, salesTax: ff ? ff[1] : null },
});

export function buildBilling(orders: Order[]): { billings: Billing[]; ledger: LedgerEntry[]; payments: Payment[]; activity: Activity[]; receiptSeq: number } {
  const byId = (id: string) => orders.find((o) => o.id === id)!;
  const billings: Billing[] = [];
  const ledger: LedgerEntry[] = [];
  const payments: Payment[] = [];
  const activity: Activity[] = [];
  const act = (recordId: string, text: string, at: string, changes?: Activity['changes']) =>
    activity.push({ id: `ba-${recordId}-${activity.length}`, module: 'billing', recordId, action: 'updated', text, user: ACC, at, changes });
  const post = (o: Order, at: string, kind: LedgerEntry['kind'], ref: string, description: string, debit: number, credit: number, orderLevel = true) =>
    ledger.push({ id: `le${ledger.length + 1}`, shipperKind: o.shipperKind, shipperId: o.shipperId, orderId: orderLevel ? o.id : undefined, date: at, kind, ref, description, debit, credit });

  /* ---------- od1 · OD-MJS-1911-000001 (LC) — worked example ---------- */
  {
    const o = byId('od1');
    const l = lines({ 'Port Charges': 12500, 'Trailer Charges': [16500, 18000], 'Token/PSW': 1200, 'Customs Seal': 1350, 'Services Charges': 13000, 'Fisheries Gate & Weight': 4500, 'Examination Charges': 3000, 'Export Certificate': 2500, 'Chamber Certificate': 1000, 'FTA Charges': 1000, 'Freight Charges': 100, 'Bill of Lading': 25, 'Insurance Charges': 5000 });
    const t = tax([13000, 1950], null);
    const snap = { lines: l, tax: t, exchangeRate: 280, rateDate: day(11, 24) };
    const tot = billingTotals({ lines: l, tax: t, exchangeRate: 280 });
    const inv: Invoice[] = [
      { number: 'INV-24115533', kind: 'ca', issuedAt: iso(11, 24, 15), amount: tot.ca.total, serviceAmount: 13000, salesTax: 1950, status: 'replaced', replacedBy: 'INV-25118264', snapshot: snap },
      { number: 'INV-24117418', kind: 'ff', issuedAt: iso(11, 24, 15), amount: tot.ff.total, serviceAmount: 0, salesTax: 0, status: 'replaced', replacedBy: 'INV-25118264', snapshot: snap },
      { number: 'INV-25118264', kind: 'consolidated', issuedAt: iso(11, 25, 12), amount: tot.total, serviceAmount: 13000, salesTax: 1950, status: 'current', snapshot: snap },
    ];
    billings.push({ id: 'bl1', orderId: o.id, status: 'submitted', lines: l, tax: t, arrangement: 'consolidated', exchangeRate: 280, rateDate: day(11, 24), invoices: inv, postedTotal: tot.total, postedCarrierCost: tot.carrier, submittedAt: iso(11, 24, 15), updatedAt: iso(11, 25, 12), updatedBy: ACC });
    post(o, iso(11, 24, 15), 'invoice', 'INV-24115533', 'Clearance Agent Invoice', tot.ca.total, 0);
    post(o, iso(11, 24, 15), 'invoice', 'INV-24117418', 'Freight Forwarder Invoice', tot.ff.total, 0);
    act(o.id, 'submitted billing to the exporter: INV-24115533 and INV-24117418 (PKR 100,000.00)', iso(11, 24, 15), [{ field: 'Status', from: 'Invoice Charges', to: 'Completed' }]);
    act(o.id, 'changed the invoice arrangement to consolidated: INV-25118264 replaces INV-24115533 and INV-24117418 (no ledger change)', iso(11, 25, 12), [{ field: 'Arrangement', from: 'Separate', to: 'Consolidated' }]);
    payments.push({ id: 'pm1', receiptNo: 'RCPT-000001', shipperKind: 'LC', shipperId: 'lc2', date: day(11, 26), amount: 40000, method: 'Bank transfer', bank: 'meezan', reference: 'MBL-TRF-558120', notes: 'Part payment against INV-25118264', allocations: [{ orderId: 'od1', amount: 40000 }], createdAt: iso(11, 26, 10), createdBy: ACC });
    post(o, iso(11, 26, 10), 'payment', 'RCPT-000001', 'Payment received · Bank transfer', 0, 40000);
    o.billed = true;
  }

  /* ---------- od2 · OD-EFE-2610-000009 (LC) — consolidated, no sales tax, settled ---------- */
  {
    const o = byId('od2');
    const l = lines({ 'Port Charges': 14000, 'Trailer Charges': [24000, 27000], 'Token/PSW': 1200, 'Customs Seal': 2025, 'Services Charges': 18000, 'Fisheries Gate & Weight': 6750, 'Examination Charges': 3000, 'Export Certificate': 2500, 'Freight Charges': 1650, 'Bill of Lading': 25, 'Insurance Charges': 6000 });
    const t = tax(null, null);
    const tot = billingTotals({ lines: l, tax: t, exchangeRate: 280 });
    const snap = { lines: l, tax: t, exchangeRate: 280, rateDate: day(11, 3) };
    billings.push({ id: 'bl2', orderId: o.id, status: 'submitted', lines: l, tax: t, arrangement: 'consolidated', exchangeRate: 280, rateDate: day(11, 3), invoices: [{ number: 'INV-03119052', kind: 'consolidated', issuedAt: iso(11, 3, 16), amount: tot.total, serviceAmount: 0, salesTax: 0, status: 'current', snapshot: snap }], postedTotal: tot.total, postedCarrierCost: tot.carrier, submittedAt: iso(11, 3, 16), updatedAt: iso(11, 3, 16), updatedBy: ACC });
    post(o, iso(11, 3, 16), 'invoice', 'INV-03119052', 'Consolidated Sales Invoice', tot.total, 0);
    act(o.id, `submitted billing to the exporter: INV-03119052 (PKR ${tot.total.toLocaleString('en-US', { minimumFractionDigits: 2 })})`, iso(11, 3, 16), [{ field: 'Status', from: 'Invoice Charges', to: 'Completed' }]);
    payments.push({ id: 'pm2', receiptNo: 'RCPT-000002', shipperKind: 'LC', shipperId: 'lc3', date: day(11, 9), amount: tot.total, method: 'Bank transfer', bank: 'mcb', reference: 'MCB-IBFT-209114', notes: 'Full settlement of INV-03119052', allocations: [{ orderId: 'od2', amount: tot.total }], createdAt: iso(11, 9, 12), createdBy: ACC });
    post(o, iso(11, 9, 12), 'payment', 'RCPT-000002', 'Payment received · Bank transfer', 0, tot.total);
    o.billed = true;
  }

  /* ---------- od13 · OD-SFP-1011-000002 (NLC) — separate, Clearance Agent only, part paid ---------- */
  {
    const o = byId('od13');
    const l = lines({ 'Port Charges': 6500, 'Trailer Charges': [8000, 9000], 'Token/PSW': 1200, 'Customs Seal': 675, 'Services Charges': 9000, 'Examination Charges': 3000, 'Export Certificate': 2500, 'Fumigation Charges': 4500 });
    const t = tax([9000, 1350], null);
    const tot = billingTotals({ lines: l, tax: t, exchangeRate: null });
    const snap = { lines: l, tax: t, exchangeRate: null, rateDate: '' };
    billings.push({ id: 'bl3', orderId: o.id, status: 'submitted', lines: l, tax: t, arrangement: 'separate', exchangeRate: null, rateDate: '', invoices: [{ number: 'INV-14112907', kind: 'ca', issuedAt: iso(11, 14, 14), amount: tot.ca.total, serviceAmount: 9000, salesTax: 1350, status: 'current', snapshot: snap }], postedTotal: tot.total, postedCarrierCost: tot.carrier, submittedAt: iso(11, 14, 14), updatedAt: iso(11, 14, 14), updatedBy: ACC });
    post(o, iso(11, 14, 14), 'invoice', 'INV-14112907', 'Clearance Agent Invoice', tot.ca.total, 0);
    act(o.id, `submitted billing: INV-14112907 (PKR ${tot.total.toLocaleString('en-US', { minimumFractionDigits: 2 })})`, iso(11, 14, 14), [{ field: 'Status', from: 'Invoice Charges', to: 'Completed' }]);
    payments.push({ id: 'pm3', receiptNo: 'RCPT-000003', shipperKind: 'NLC', shipperId: 'sh5', date: day(11, 19), amount: 20000, method: 'Cheque', bank: 'ubl', reference: 'CHQ 00418827', notes: '', allocations: [{ orderId: 'od13', amount: 20000 }], createdAt: iso(11, 19, 11), createdBy: ACC });
    post(o, iso(11, 19, 11), 'payment', 'RCPT-000003', 'Payment received · Cheque', 0, 20000);
    o.billed = true;
  }

  /* ---------- od7 · OD-MSF-0511-000003 (NLC) — draft ---------- */
  {
    const o = byId('od7');
    const l = lines({ 'Port Charges': 11000, 'Trailer Charges': 15000, 'Token/PSW': 1200, 'Customs Seal': 1350, 'Services Charges': 12000, 'Fisheries Gate & Weight': 4500, 'Freight Charges': 850 });
    billings.push({ id: 'bl4', orderId: o.id, status: 'draft', lines: l, tax: tax(null, null), arrangement: 'consolidated', exchangeRate: null, rateDate: '', invoices: [], postedTotal: 0, postedCarrierCost: 0, updatedAt: iso(11, 26, 17), updatedBy: ACC });
    act(o.id, 'saved billing as draft', iso(11, 26, 17));
    o.billed = false;
  }

  /* ---------- MSF advance (unallocated) ---------- */
  payments.push({ id: 'pm4', receiptNo: 'RCPT-000004', shipperKind: 'NLC', shipperId: 'sh1', date: day(11, 15), amount: 50000, method: 'Online (IBFT / RAAST)', bank: 'js', reference: 'RAAST-7781204', notes: 'Advance against upcoming orders', allocations: [], createdAt: iso(11, 15, 13), createdBy: ACC });
  post(byId('od7'), iso(11, 15, 13), 'payment', 'RCPT-000004', 'Advance received · Online (IBFT / RAAST)', 0, 50000, false);

  return { billings, ledger, payments, activity, receiptSeq: 4 };
}
