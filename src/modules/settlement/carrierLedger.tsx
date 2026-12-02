import { useNavigate, useParams } from 'react-router-dom';
import { L } from '../../ds';
import { Shell } from '../../app/Shell';
import { useDb } from '../../store/db';
import { ExportButton, HOME, ListPage } from '../../engine/pages';
import { NotFound } from '../common';
const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
import { money } from '../billing/calc';
import { CARRIER_LEDGER, SETTLEMENTS, carrierBalance, carrierCode, carrierTxns, dmy, outsourced } from './calc';
import { NewTag } from '../../engine/newTag';
import { TxnTable } from './ui';

const TITLE = 'Carrier Service Ledger';
const whole = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;

/* ================= Listing (FR-11-UC-03) ================= */
export function CarrierLedgerList() {
  const db = useDb();
  const nav = useNavigate();
  const rows = outsourced(db).map((c) => ({ id: c.id, code: carrierCode(db, c.id), name: c.name, status: c.status, ...carrierBalance(db, c.id) }))
    .sort((a, b) => b.payable - a.payable || b.expense - a.expense || a.name.localeCompare(b.name));
  type Row = (typeof rows)[number];
  return (
    <ListPage
      title={TITLE}
      status={<NewTag features={['carrierLedger']} />}
      info="Outsourced carrier service providers only. Expenses come from posted order billing (Actual Paid); payments come from carrier settlements."
      loadingKey="carrier-ledger"
      stats={[
        { id: 'ex', icon: 'local_shipping', label: 'Total carrier expense', value: whole(rows.reduce((s, r) => s + r.expense, 0)) },
        { id: 'pd', icon: 'payments', label: 'Total payments', value: whole(rows.reduce((s, r) => s + r.paid, 0)) },
        { id: 'pa', icon: 'stat-money', label: 'Outstanding payable', value: whole(rows.reduce((s, r) => s + r.payable, 0)) },
        { id: 'ad', icon: 'account_balance', label: 'Advance paid', value: whole(rows.reduce((s, r) => s + r.advance, 0)) },
      ]}
      actions={[
        <ExportButton key="ex" fileName="carrier-service-ledger" headers={['Carrier Service ID', 'Provider Name', 'Total Expense (PKR)', 'Total Payments (PKR)', 'Outstanding Payable (PKR)', 'Advance Paid (PKR)']}
          rows={() => rows.map((r) => [r.code, r.name, r.expense, r.paid, r.payable, r.advance])} />,
        <L.Button key="pay" variant="primary" icon="add" label="Add Settlement" onClick={() => nav(`${SETTLEMENTS}/new?category=carrier`)} />,
      ]}
      table={{
        rows,
        searchPlaceholder: 'Search provider',
        tabs: [
          { id: 'all', label: 'All', count: rows.length },
          { id: 'pay', label: 'With payable', count: rows.filter((r) => r.payable > 0).length, filter: (r: Row) => r.payable > 0 },
          { id: 'adv', label: 'With advance', count: rows.filter((r) => r.advance > 0).length, filter: (r: Row) => r.advance > 0 },
        ],
        columns: [
          { id: 'code', label: 'Carrier Service ID', priority: 'high', width: 160, render: (r: Row) => <span className="type-table-cell">{r.code}</span> },
          { id: 'name', label: 'Provider Name', type: 'link', priority: 'high', sticky: 'start', minWidth: 240, locked: true, href: (r: Row) => `${CARRIER_LEDGER}/${r.id}` },
          { id: 'expense', label: 'Total Expense', align: 'right', priority: 'high', render: (r: Row) => <span className="type-table-cell">{money(r.expense)}</span> },
          { id: 'paid', label: 'Total Payments', align: 'right', priority: 'high', render: (r: Row) => <span className="type-table-cell">{money(r.paid)}</span> },
          { id: 'payable', label: 'Outstanding Payable', align: 'right', priority: 'high', render: (r: Row) => <span className="type-table-cell ca-strong">{money(r.payable)}</span> },
          { id: 'advance', label: 'Advance Paid', align: 'right', priority: 'medium', render: (r: Row) => <span className="type-table-cell">{money(r.advance)}</span> },
          {
            id: 'act', label: '', sticky: 'end', width: 64, locked: true,
            render: (r: Row) => <L.RowActionsButton actions={[{ id: 'open', label: 'Open Ledger', icon: 'receipt_long' }, { id: 'pay', label: 'Add Settlement', icon: 'payments' }]}
              onAction={(a: string) => nav(a === 'open' ? `${CARRIER_LEDGER}/${r.id}` : `${SETTLEMENTS}/new?category=carrier&carrier=${r.id}`)} />,
          },
        ],
      }}
      empty={{ icon: 'local_shipping', title: 'No outsourced providers', description: 'Owned providers aren’t listed. Add an outsourced trucking company in Carrier Management.' }}
    />
  );
}

/* ================= Provider ledger detail ================= */
export function CarrierLedgerPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const c = db.companies.find((x) => x.id === id);
  if (!c || c.owned) return <NotFound module={TITLE} href={CARRIER_LEDGER} />;
  const b = carrierBalance(db, c.id);
  const txns = carrierTxns(db, c.id);
  const label = (n: number) => (n < 0 ? `${num(-n)} Adv.` : num(n));
  return (
    <Shell width="detail">
      <L.PageHeader
        variant="detail"
        breadcrumb={[HOME, { label: TITLE, href: CARRIER_LEDGER }, { label: c.name }]}
        title={c.name}
        status={<span className="ca-title-tags"><L.Tag label={carrierCode(db, c.id)} /><NewTag features={['carrierLedger']} /></span>}
        onBack={() => nav(CARRIER_LEDGER)}
        backLabel={`Back to ${TITLE}`}
        actions={[<L.Button key="pay" variant="primary" icon="add" label="Add Settlement" onClick={() => nav(`${SETTLEMENTS}/new?category=carrier&carrier=${c.id}`)} />]}
      />
      <L.DetailsCard title="Ledger Summary" icon="account_balance" columns={4} items={[
        { label: 'Total Carrier Expense', value: money(b.expense) },
        { label: 'Total Payments', value: money(b.paid) },
        { label: 'Outstanding Payable', value: <span className="ca-strong">{money(b.payable)}</span> },
        { label: 'Advance Paid', value: money(b.advance) },
        { label: 'Position', value: b.payable > 0 ? 'Payable' : b.advance > 0 ? 'Advance' : 'Settled' },
        { label: 'Focal Person', value: c.focalPerson },
        { label: 'Contact', value: c.contact },
        { label: 'Last Transaction', value: b.last ? dmy(b.last) : undefined },
      ]} />
      <L.DetailSection icon="receipt_long" title="Transactions" className="ca-txn-section">
        <TxnTable txns={txns} sign={-1} balanceLabel={label}
          empty={<L.EmptyState icon="receipt_long" title="No transactions yet" description="Carrier expenses appear when billing is submitted for an order this provider carried." />} />
      </L.DetailSection>
    </Shell>
  );
}
