import type { ChargeLine, ServiceKey } from './types';

/* Invoice expense heads, FR-09 table. `carrier: true` = Actual Paid counts toward carrier cost automatically. */
export const EXPENSE_HEADS: { head: string; service: ServiceKey; currency: 'PKR' | 'USD' | 'DAYS'; carrier?: boolean }[] = [
  { head: 'Port Charges', service: 'ca', currency: 'PKR' },
  { head: 'Trailer Charges', service: 'ca', currency: 'PKR', carrier: true },
  { head: 'Trailer Detention', service: 'ca', currency: 'PKR', carrier: true },
  { head: 'Token/PSW', service: 'ca', currency: 'PKR' },
  { head: 'Customs Seal', service: 'ca', currency: 'PKR' },
  { head: 'Services Charges', service: 'ca', currency: 'PKR' },
  { head: 'Fisheries Gate & Weight', service: 'ca', currency: 'PKR' },
  { head: 'Examination Charges', service: 'ca', currency: 'PKR' },
  { head: 'Export Certificate', service: 'ca', currency: 'PKR' },
  { head: 'Fumigation Charges', service: 'ca', currency: 'PKR' },
  { head: 'Chamber Certificate', service: 'ca', currency: 'PKR' },
  { head: 'FTA Charges', service: 'ca', currency: 'PKR' },
  { head: 'Freight Charges', service: 'ff', currency: 'USD' },
  { head: 'Amendment Charges', service: 'ff', currency: 'USD' },
  { head: 'Bill of Lading', service: 'ff', currency: 'USD' },
  { head: 'AMS Charges', service: 'ff', currency: 'USD' },
  { head: 'LOLO Charges', service: 'ff', currency: 'USD' },
  { head: 'Shipping Lines Seal', service: 'ff', currency: 'USD' },
  { head: 'CRO Charges', service: 'ff', currency: 'USD' },
  { head: 'Telex Charges', service: 'ff', currency: 'USD' },
  { head: 'Plugin Days', service: 'ff', currency: 'DAYS' },
  { head: 'Plugin Charges', service: 'ff', currency: 'USD' },
  { head: 'Roll Over Charges', service: 'ff', currency: 'USD' },
  { head: 'Export Service', service: 'ff', currency: 'USD' },
  { head: 'Insurance Charges', service: 'ff', currency: 'PKR' },
  { head: 'Dum Container', service: 'ff', currency: 'PKR' },
];
export const CARRIER_HEADS = EXPENSE_HEADS.filter((h) => h.carrier).map((h) => h.head);
export const SERVICE_LABEL: Record<ServiceKey, string> = { ca: 'Clearance Agent Services', ff: 'Freight Forwarding Services' };
export const INVOICE_LABEL = { consolidated: 'Consolidated Sales Invoice', ca: 'Clearance Agent Invoice', ff: 'Freight Forwarder Invoice' } as const;
export const PAYMENT_METHODS = ['Bank transfer', 'Cheque', 'Online (IBFT / RAAST)', 'Cash'];

/** Empty charge lines for a new billing: every standard head, Same as paid checked. */
export function blankLines(): ChargeLine[] {
  return EXPENSE_HEADS.map((h, i) => ({ id: `l${i + 1}`, head: h.head, service: h.service, currency: h.currency, actualPaid: null, same: true, billToShipper: null }));
}
