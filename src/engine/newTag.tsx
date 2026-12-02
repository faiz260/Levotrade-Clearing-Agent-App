import { L } from '../ds';

/** Features added in this web app that the original Levotrade system doesn't have
 *  (Levotrade Nu – Clearing Agent Requirements, US01–US09). Each one carries the green New tag. */
export const NEW_FEATURES = {
  masterInvoice: 'US01 · Master Invoice against a shipper',
  reminder: 'US02 · Payment reminder with the Master Invoice',
  services: 'US03 · Service selection on orders',
  owned: 'US04 · Owned checkbox in Carrier Management',
  expenseType: 'US05 · Expense Type on additional charges',
  ownedReport: 'US06 · Owned Carrier Service Report',
  carrierLedger: 'US07 · Carrier Service Provider General Ledger',
  settlements: 'US08 · Generalized Settlements by category',
  difference: 'US09 · Order-wise Difference Report',
} as const;
export type NewFeature = keyof typeof NEW_FEATURES;

/** Small green "New" tag; the tooltip names the feature(s). */
export function NewTag({ features, compact }: { features: NewFeature[]; compact?: boolean }) {
  const text = `New in this web app — not in the original Levotrade system: ${features.map((f) => NEW_FEATURES[f]).join('; ')}`;
  return (
    <L.Tooltip content={text}>
      <span className={'ca-new' + (compact ? ' ca-new--sm' : '')} tabIndex={0} aria-label={text} data-new={features.join(' ')}>New</span>
    </L.Tooltip>
  );
}
