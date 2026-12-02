import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../../ds';
import { Shell } from '../../app/Shell';
import { useDb } from '../../store/db';
import type { Order } from '../../store/types';
import { countryCode } from '../../store/orderRef';
import type { ShipperKind, Stage } from '../../store/types';
import { ExportButton, HOME, ListPage, useFirstLoad, type RowAction } from '../../engine/pages';
import { StatusConfirm } from '../../engine/Confirm';
import { toggleStatus } from '../../engine/records';
import { fmtDate } from '../../lib/format';
import { NotFound } from '../common';
import { ORDERS, STEP_LABEL, allDrayedOff, docsReason, documentsPending, orderStatusBadge, orderStatusKey, parseRef, shipperRef, shipperView, stageOf, statesFor, stepState, type StepId } from './logic';
import { DocumentsHost, useDocuments } from './documents';

export const kindTag = (kind: 'LC' | 'NLC') => <L.Tag kind={kind === 'LC' ? 'lc' : 'nlc'} label={kind} />;

/* ================= Shipper Order Summary ================= */
export function OrderSummary() {
  const db = useDb();
  const nav = useNavigate();
  const active = db.orders.filter((o) => o.status === 'active');
  const groups = new Map<string, Order[]>();
  db.orders.forEach((o) => { const k = shipperRef(o.shipperKind, o.shipperId); groups.set(k, [...(groups.get(k) || []), o]); });
  const rows = Array.from(groups.entries()).map(([ref, list]) => {
    const s = shipperView(db, list[0].shipperKind, list[0].shipperId);
    const act = list.filter((o) => o.status === 'active');
    return {
      id: ref, name: s?.name || '—', code: s?.code || '', kind: list[0].shipperKind, type: list[0].shipperKind,
      total: list.length, atBooking: act.filter((o) => !!o.booking).length, atInvoice: act.filter((o) => stageOf(o) === 'invoice').length,
      pending: act.filter((o) => stageOf(o) === 'pending').length,
      last: list.map((o) => o.orderDate).sort().pop() || '',
    };
  }).sort((a, b) => b.last.localeCompare(a.last));
  type Row = (typeof rows)[number];
  const stats = [
    { id: 'sh', icon: 'groups', label: 'Shippers with orders', value: rows.length },
    { id: 'to', icon: 'inventory_2', label: 'Total orders', value: db.orders.length },
    { id: 'new', icon: 'hourglass_top', label: 'New orders', value: active.filter((o) => stageOf(o) === 'pending').length },
    { id: 'docs', icon: 'description', label: 'Documents pending', value: active.filter(documentsPending).length },
  ];
  return (
    <ListPage
      title="Orders"
      loadingKey="order-summary"
      activityHref={`${ORDERS}/activity`}
      stats={stats}
      actions={[
        <ExportButton key="ex" fileName="shipper-order-summary" headers={['Shipper name', 'Shipper type', 'Total orders', 'At booking info', 'At invoice charges']}
          rows={() => rows.map((r) => [r.name, r.kind, r.total, r.atBooking, r.atInvoice])} />,
        <L.Button key="add" variant="primary" icon="add" label="Add Order" onClick={() => nav(`${ORDERS}/new`)} />,
      ]}
      table={{
        rows,
        tabs: [
          { id: 'all', label: 'All', count: rows.length },
          { id: 'NLC', label: 'My Shippers', count: rows.filter((r) => r.kind === 'NLC').length, filter: (r: Row) => r.kind === 'NLC' },
          { id: 'LC', label: 'Levotrade Shippers', count: rows.filter((r) => r.kind === 'LC').length, filter: (r: Row) => r.kind === 'LC' },
        ],
        searchPlaceholder: 'Search shipper',
        columns: [
          { id: 'name', label: 'Shipper Name', type: 'link', priority: 'high', sticky: 'start', minWidth: 240, locked: true, href: (r: Row) => `${ORDERS}/shipper/${r.id}` },
          { id: 'type', label: 'Shipper Type', priority: 'high', render: (r: Row) => kindTag(r.kind) },
          { id: 'total', label: 'Total Orders', type: 'number', align: 'right', priority: 'high' },
          { id: 'atBooking', label: 'At Booking Info', type: 'number', align: 'right', priority: 'medium' },
          { id: 'atInvoice', label: 'At Invoice Charges', type: 'number', align: 'right', priority: 'medium' },
          { id: 'last', label: 'Last Order', priority: 'low', render: (r: Row) => <span className="type-table-cell">{fmtDate(r.last)}</span> },
          { id: 'act', label: '', sticky: 'end', width: 64, locked: true, render: (r: Row) => <L.IconButton icon="visibility" size="sm" label={`View ${r.name} orders`} onClick={() => nav(`${ORDERS}/shipper/${r.id}`)} /> },
        ],
      }}
      empty={{ icon: 'inventory_2', title: 'No orders yet', description: 'Create the first order for one of your shippers.', actionLabel: 'Add Order', onAction: () => nav(`${ORDERS}/new`) }}
    />
  );
}

/* ================= Row actions shared by listing and order page ================= */
export function orderRowActions(o: Order): RowAction[] {
  const step = (id: StepId, icon: string): RowAction => {
    const s = stepState(o, id);
    return { id, label: STEP_LABEL[id], icon, disabled: !s.ok, disabledReason: s.reason, description: s.ok && s.done ? 'Added' : undefined };
  };
  return [
    { id: 'view', label: 'View', icon: 'visibility' },
    { id: 'edit', label: 'Edit', icon: 'edit' },
    { id: 'sep1', label: '', separator: true },
    step('booking', 'directions_boat'),
    step('tracking', 'route'),
    step('vessel', 'directions_boat'),
    step('gd', 'assignment'),
    { id: 'billing', label: 'Order Billing', icon: 'request_quote', disabled: !(o.status === 'active' && (stageOf(o) === 'invoice' || stageOf(o) === 'completed')), disabledReason: o.status !== 'active' ? 'Activate this order first' : 'Available at Invoice Charges', description: o.billed ? 'Submitted' : undefined },
    { id: 'sep2', label: '', separator: true },
    { id: 'documents', label: 'Shipment Documents', icon: 'description' },
    { id: 'gatepass', label: 'Gate Pass', icon: 'article', disabled: !o.booking, disabledReason: docsReason(o) },
    { id: 'vgm', label: 'VGM Undertaking', icon: 'article', disabled: !o.booking, disabledReason: docsReason(o) },
    { id: 'sep3', label: '', separator: true },
    o.status === 'active' ? { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true } : { id: 'toggle', label: 'Activate', icon: 'toggle_on' },
  ];
}
export function useOrderActions() {
  const nav = useNavigate();
  const docs = useDocuments();
  const [toggle, setToggle] = useState<Order | null>(null);
  const run = (o: Order, id: string) => {
    if (id === 'view') nav(`${ORDERS}/${o.id}`);
    else if (id === 'edit') nav(`${ORDERS}/${o.id}/edit`);
    else if (['booking', 'tracking', 'vessel', 'gd'].includes(id)) nav(`${ORDERS}/${o.id}?tab=${id}`);
    else if (id === 'documents' || id === 'gatepass' || id === 'vgm') docs.open(o, id);
    else if (id === 'billing') nav(`/order-billings/${o.id}`);
    else if (id === 'toggle') setToggle(o);
  };
  const host = (
    <>
      <DocumentsHost state={docs} />
      <StatusConfirm
        open={!!toggle}
        activate={toggle?.status === 'inactive'}
        name={toggle?.orderId || ''}
        consequence={`${toggle?.orderId} stays in the shipper’s order listing as Inactive and can’t move to its next step until it’s activated.`}
        onCancel={() => setToggle(null)}
        onConfirm={() => {
          const to = toggleStatus('orders', toggle!.id, 'orders', toggle!.id, toggle!.orderId);
          toast.success(to === 'active' ? 'Order activated' : 'Order deactivated', toggle!.orderId);
          setToggle(null);
        }}
      />
    </>
  );
  return { run, host };
}

/** Order state: the step the order is on. Drawn as progress dots + label so it never reads as a status pill. */
/** Secondary status once every container in the booking is drayed off. */
export function DrayedOffChip() {
  return <span className="ca-state ca-state--drayed" title="Every container in this booking has been drayed off"><L.Icon name="local_shipping" size={14} /><span className="ca-state__label">Drayed Off</span></span>;
}
export function StateChip({ stage, kind }: { stage: Stage; kind: ShipperKind }) {
  const steps = statesFor(kind);
  const at = steps.findIndex((s) => s.id === stage);
  if (at < 0) return null;
  return (
    <span className="ca-state" title={`Step ${at + 1} of ${steps.length}: ${steps[at].label}`}>
      <span className="ca-state__dots" aria-hidden="true">{steps.map((s, i) => <i key={s.id} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} />)}</span>
      <span className="ca-state__label">{steps[at].label}</span>
    </span>
  );
}

/* ================= Shipper Order Listing ================= */
export function ShipperOrders() {
  const { ref } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const loading = useFirstLoad('shipper-orders-' + ref);
  const acts = useOrderActions();
  const parsed = parseRef(ref || '');
  const shipper = parsed ? shipperView(db, parsed.kind, parsed.id) : null;
  if (!parsed || !shipper) return <NotFound module="Orders" href={ORDERS} />;
  const orders = db.orders.filter((o) => o.shipperKind === parsed.kind && o.shipperId === parsed.id);
  const rows = orders.map((o) => {
    const st = stageOf(o);
    return {
      id: o.id, orderId: o.orderId, stage: st, status: o.status, containers: o.containers.map((c) => c.containerNo),
      containerText: o.containers.map((c) => c.containerNo).join(' '), booking: o.booking?.bookingNo || '',
      destination: { label: o.destinationPort, code: countryCode(o.destinationCountry) }, destText: `${o.destinationPort}, ${o.destinationCountry}`, country: o.destinationCountry,
      recDate: o.orderDate, rec: o, statusKey: orderStatusKey(o), state: o.status === 'active' && allDrayedOff(o) ? 'drayed' : o.status === 'active' && st !== 'completed' ? st : '',
    };
  }).sort((a, b) => b.recDate.localeCompare(a.recDate));
  type Row = (typeof rows)[number];
  const states = statesFor(parsed.kind);
  const tabs = [
    { id: 'all', label: 'All', count: rows.length },
    { id: 'pending', label: 'Pending', count: rows.filter((r) => r.statusKey === 'pending').length, filter: (r: Row) => r.statusKey === 'pending' },
    { id: 'completed', label: 'Completed', count: rows.filter((r) => r.statusKey === 'completed').length, filter: (r: Row) => r.statusKey === 'completed' },
    { id: 'inactive', label: 'Inactive', count: rows.filter((r) => r.statusKey === 'inactive').length, filter: (r: Row) => r.statusKey === 'inactive' },
  ];
  const countries = Array.from(new Set(rows.map((r) => r.country))).sort();
  const docBtns = (r: Row) => (
    <L.Popover align="start" width={220} ariaLabel="Generate documents"
      trigger={<L.Button size="sm" icon="article" label="Generate documents" iconOnly menu disabled={!r.rec.booking} disabledReason={docsReason(r.rec)} />}>
      {(close: () => void) => (
        <L.ActionMenu static label="Documents"
          actions={[{ id: 'gatepass', label: 'Gate Pass', icon: 'article', description: 'One page per container' }, { id: 'vgm', label: 'VGM Undertaking', icon: 'article', description: 'One per container' }]}
          onSelect={(id: string) => { close(); acts.run(r.rec, id); }} />
      )}
    </L.Popover>
  );
  const addHref = `${ORDERS}/new?shipper=${ref}`;
  return (
    <Shell>
      <L.PageHeader
        variant="detail"
        breadcrumb={[HOME, { label: 'Orders', href: ORDERS }, { label: shipper.name }]}
        title={shipper.name}
        status={kindTag(shipper.kind)}
        actions={[
          <ExportButton key="ex" fileName={`orders-${shipper.code}`} headers={['Order ID', 'Container No.(s)', 'Booking No.', 'Destination', 'Rec. Date', 'Status', 'State']}
            rows={() => rows.map((r) => [r.orderId, r.containerText, r.booking || '-', r.destText, fmtDate(r.recDate), orderStatusBadge(r.rec).label || 'Inactive', (r.state === 'drayed' ? 'Drayed Off' : statesFor(r.rec.shipperKind).find((x) => x.id === r.state)?.label) || '-'])} />,
          <L.Button key="add" variant="primary" icon="add" label="Add Order" disabled={shipper.status !== 'active'} disabledReason="This shipper is inactive" onClick={() => nav(addHref)} />,
        ]}
      />
      <L.DataTableCard
        selectable={false}
        pageSize={10}
        loading={loading}
        rows={rows}
        tabs={tabs}
        searchPlaceholder="Search order ID, container or booking no."
        filters={[
          { id: 'state', label: 'State', options: [...states.map((s) => ({ value: s.id, label: s.label })), { value: 'drayed', label: 'Drayed Off' }] },
          { id: 'country', label: 'Destination Country', options: countries.map((c) => ({ value: c, label: c })) },
          { id: 'recDate', label: 'Rec. Date (From – To)', type: 'daterange', icon: 'calendar' },
        ]}
        columns={[
          { id: 'orderId', label: 'Order ID', type: 'link', priority: 'high', sticky: 'start', width: 200, locked: true, href: (r: Row) => `${ORDERS}/${r.id}` },
          { id: 'containers', label: 'Containers', priority: 'high', align: 'right', width: 150, render: (r: Row) => (r.containers.length ? <span className="type-table-cell">{r.containers.length}</span> : <span className="ca-muted">-</span>) },
          { id: 'booking', label: 'Booking No.', priority: 'high', render: (r: Row) => (r.booking ? <span className="type-table-cell">{r.booking}</span> : <span className="ca-muted">-</span>) },
          { id: 'destination', label: 'Destination', type: 'flag', priority: 'medium', width: 150 },
          { id: 'recDate', label: 'Rec. Date', priority: 'medium', render: (r: Row) => <span className="type-table-cell">{fmtDate(r.recDate)}</span> },
          { id: 'statusKey', label: 'Status', priority: 'high', width: 130, render: (r: Row) => <L.StatusBadge {...orderStatusBadge(r.rec)} /> },
          { id: 'state', label: 'State', priority: 'high', width: 190, render: (r: Row) => (r.state === 'drayed' ? <DrayedOffChip /> : r.state ? <StateChip stage={r.state as Stage} kind={r.rec.shipperKind} /> : <span className="ca-muted">-</span>) },
          {
            id: 'docs', label: 'Documents', priority: 'high', sticky: 'end', width: 140, locked: true,
            render: (r: Row) => (
              <div className="lt-cell-status">
                {docBtns(r)}
                <L.RowActionsButton actions={orderRowActions(r.rec)} onAction={(id: string) => acts.run(r.rec, id)} />
              </div>
            ),
          },
        ]}
        empty={<L.EmptyState icon="inventory_2" title="No orders for this shipper yet" description="Create an order to start booking, tracking and documents." action={{ label: 'Add Order', icon: 'add', variant: 'primary', onClick: () => nav(addHref) }} />}
      />
      {acts.host}
    </Shell>
  );
}

