import { useNavigate } from 'react-router-dom';
import { L } from '../../ds';
import { useDb } from '../../store/db';
import { ExportButton, ListPage, type RowAction } from '../../engine/pages';
import { ORDERS, orderShipper, shipperRef } from '../orders/logic';
import { kindTag } from '../orders/lists';
import { BILLINGS, BILLING_STATUS, LEDGER, billableOrders, billingFor, billingStatus, type BillingStatus } from './actions';
import { billingTotals, money } from './calc';

export function BillingList() {
  const db = useDb();
  const nav = useNavigate();
  const rows = billableOrders(db).map((o) => {
    const b = billingFor(db, o.id);
    const st = billingStatus(db, o);
    const live = b?.invoices.filter((i) => i.status === 'current') || [];
    const s = orderShipper(db, o);
    return {
      id: o.id, orderId: o.orderId, shipper: s?.name || '—', kind: o.shipperKind, ref: shipperRef(o.shipperKind, o.shipperId),
      services: o.serviceTypes.map((x) => (x === 'Clearance Agent' ? 'Clearance' : 'Freight')),
      billed: st === 'submitted' ? b!.postedTotal : st === 'draft' ? billingTotals(b!).total : null,
      arrangement: st === 'submitted' ? (b!.arrangement === 'consolidated' ? 'Consolidated' : 'Separate') : '',
      invoices: live.map((i) => i.number), invoiceText: live.map((i) => i.number).join(' '), st, date: o.orderDate,
    };
  }).sort((a, b) => (a.st === b.st ? b.date.localeCompare(a.date) : order(a.st) - order(b.st)));
  type Row = (typeof rows)[number];
  const count = (s: BillingStatus) => rows.filter((r) => r.st === s).length;
  const actions = (r: Row): RowAction[] => [
    { id: 'open', label: r.st === 'not_started' ? 'Record charges' : r.st === 'draft' ? 'Continue billing' : 'View billing', icon: r.st === 'submitted' ? 'visibility' : 'edit_note' },
    { id: 'invoices', label: 'Sales Invoices', icon: 'receipt', disabled: r.st !== 'submitted', disabledReason: 'Submit the billing first' },
    { id: 'sep', label: '', separator: true },
    { id: 'order', label: 'View Order', icon: 'inventory_2' },
    { id: 'ledger', label: 'Shipper Ledger', icon: 'account_balance' },
  ];
  const run = (r: Row, id: string) => {
    if (id === 'open') nav(`${BILLINGS}/${r.id}`);
    else if (id === 'invoices') nav(`${BILLINGS}/${r.id}?tab=invoices`);
    else if (id === 'order') nav(`${ORDERS}/${r.id}`);
    else if (id === 'ledger') nav(`${LEDGER}/${r.ref}`);
  };
  return (
    <ListPage
      title="Order Billings"
      loadingKey="order-billings"
      activityHref={`${BILLINGS}/activity`}
      info="Orders appear here once they reach Invoice Charges."
      actions={[
        <ExportButton key="ex" fileName="order-billings" headers={['Order ID', 'Shipper', 'Shipper type', 'Services', 'Billed (PKR)', 'Arrangement', 'Invoice no(s)', 'Billing status']}
          rows={() => rows.map((r) => [r.orderId, r.shipper, r.kind, r.services.join(' + '), r.billed ?? '', r.arrangement, r.invoices.join(' '), BILLING_STATUS[r.st].label])} />,
      ]}
      table={{
        rows,
        tabs: [
          { id: 'all', label: 'All', count: rows.length },
          { id: 'not_started', label: 'Not Started', count: count('not_started'), filter: (r: Row) => r.st === 'not_started' },
          { id: 'draft', label: 'Draft', count: count('draft'), filter: (r: Row) => r.st === 'draft' },
          { id: 'submitted', label: 'Submitted', count: count('submitted'), filter: (r: Row) => r.st === 'submitted' },
        ],
        searchPlaceholder: 'Search order ID, shipper or invoice no.',
        filters: [
          { id: 'kind', label: 'Shipper Type', options: [{ value: 'NLC', label: 'My Shippers (NLC)' }, { value: 'LC', label: 'Levotrade Shippers (LC)' }] },
          { id: 'arrangement', label: 'Arrangement', options: [{ value: 'Consolidated', label: 'Consolidated' }, { value: 'Separate', label: 'Separate' }] },
          { id: 'date', label: 'Order Date (From – To)', type: 'daterange', icon: 'calendar' },
        ],
        columns: [
          { id: 'orderId', label: 'Order ID', type: 'link', priority: 'high', sticky: 'start', width: 190, locked: true, href: (r: Row) => `${BILLINGS}/${r.id}` },
          { id: 'shipper', label: 'Shipper', priority: 'high', minWidth: 200, render: (r: Row) => <span className="ca-inline">{kindTag(r.kind)}<span className="type-table-cell">{r.shipper}</span></span> },
          { id: 'services', label: 'Services', priority: 'medium', width: 160, render: (r: Row) => <L.TagList items={r.services.map((x) => ({ label: x }))} max={2} /> },
          { id: 'billed', label: 'Billed (PKR)', align: 'right', priority: 'high', width: 130, render: (r: Row) => (r.billed === null ? <span className="ca-muted">—</span> : <span className={r.st === 'draft' ? 'type-table-cell ca-muted' : 'type-table-cell'}>{money(r.billed, '').trim()}</span>) },
          { id: 'arrangement', label: 'Arrangement', priority: 'medium', width: 124, render: (r: Row) => (r.arrangement ? <span className="type-table-cell">{r.arrangement}</span> : <span className="ca-muted">—</span>) },
          { id: 'invoices', label: 'Invoice No(s)', priority: 'medium', width: 170, render: (r: Row) => (r.invoices.length ? <L.TagList items={r.invoices.map((x) => ({ label: x }))} max={1} /> : <span className="ca-muted">Not issued</span>) },
          {
            id: 'st', label: 'Billing Status', priority: 'high', sticky: 'end', width: 176, locked: true,
            render: (r: Row) => (
              <div className="lt-cell-status">
                <L.StatusBadge {...BILLING_STATUS[r.st]} />
                <L.RowActionsButton actions={actions(r)} onAction={(id: string) => run(r, id)} />
              </div>
            ),
          },
        ],
      }}
      empty={{ icon: 'receipt_long', title: 'No orders to bill yet', description: 'Orders show here once booking, tracking and vessel info (and GD info for LC orders) are done.' }}
    />
  );
}
const order = (s: BillingStatus) => (s === 'not_started' ? 0 : s === 'draft' ? 1 : 2);

