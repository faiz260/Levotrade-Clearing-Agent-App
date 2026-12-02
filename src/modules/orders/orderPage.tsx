import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { L } from '../../ds';
import { useDb } from '../../store/db';
import { countryCode } from '../../store/orderRef';
import { ActivityPage, HOME } from '../../engine/pages';
import { Shell } from '../../app/Shell';
import { DiscardConfirm } from '../../engine/Confirm';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { NotFound } from '../common';
import { ORDERS, STEP_LABEL, allDrayedOff, nextStep, orderShipper, orderStatusBadge, shipperRef, stageOf, stepState, type StepId } from './logic';
import { BookingForm, GdForm, TrackingForm, VesselForm, type StepProps } from './steps';
import { DrayedOffChip, StateChip, kindTag, useOrderActions } from './lists';
import { DrayOffDialog, DrayOffTab } from './drayOff';
import { NewTag } from '../../engine/newTag';
import { allDocuments } from './documents';


export function OrderPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const acts = useOrderActions();
  const [sp, setSp] = useSearchParams();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const [draySel, setDraySel] = useState<string[]>([]);
  const [drayOpen, setDrayOpen] = useState(false);
  const o = db.orders.find((x) => x.id === id);
  if (!o) return <NotFound module="Orders" href={ORDERS} />;
  const shipper = orderShipper(db, o);
  const stage = stageOf(o);
  const lc = o.shipperKind === 'LC';
  const listHref = `${ORDERS}/shipper/${shipperRef(o.shipperKind, o.shipperId)}`;
  const line = db.lines.find((l) => l.id === o.booking?.lineId);
  const vessel = db.vessels.find((v) => v.id === o.vessel?.vesselId);
  const docs = allDocuments(o);
  const next = nextStep(o);
  const tabIds = ['booking', 'tracking', 'vessel', 'gd', 'documents', 'drayoff'];
  const tab = tabIds.includes(sp.get('tab') || '') ? sp.get('tab')! : next || 'booking';
  const setTab = (t: string) => setSp((x) => { x.set('tab', t); return x; }, { replace: true });
  const goTab = (t: string, force?: boolean) => { if (force) { setDirty(false); setTab(t); } else if (dirty && t !== tab) setPendingTab(t); else setTab(t); };

  /* Step forms live in the tabs; their Discard / Save are portalled into the tab bar. */
  const slotEl = <span key="slot" ref={setSlot} className="ca-tab-slot" />;
  const stepProps = { order: o, slot, onDirty: setDirty, goTab };
  const stepTab = (sid: StepId, Comp: (p: StepProps) => JSX.Element) => {
    const st = stepState(o, sid);
    return {
      id: sid, label: STEP_LABEL[sid], count: sid === 'booking' && o.containers.length ? o.containers.length : undefined,
      actions: st.ok ? [slotEl] : [],
      content: <Comp key={`${sid}-${o.updatedAt}`} {...stepProps} />,
    };
  };
  const tabs = [
    stepTab('booking', BookingForm),
    stepTab('tracking', TrackingForm),
    stepTab('vessel', VesselForm),
    stepTab('gd', GdForm),
    {
      id: 'documents', label: 'Shipment Documents', count: docs.length,
      actions: [{ icon: 'upload', label: 'Shipment Documents', onClick: () => acts.run(o, 'documents') }],
      content: (
        <L.DataTableCard selectable={false} pageSize={10} searchPlaceholder="Search documents"
          rows={docs.map((d) => ({ id: d.id, type: d.type, name: d.name, source: d.fromExporter ? 'exporter' : d.own ? 'own' : 'form', at: d.at, by: d.by }))}
          columns={[
            { id: 'type', label: 'Document Type', priority: 'high', minWidth: 200 },
            { id: 'name', label: 'File', priority: 'high', minWidth: 220 },
            { id: 'source', label: 'Source', priority: 'medium', render: (r: { source: string; by: string }) => (r.source === 'exporter' ? <L.Tag label="From exporter" kind="lc" /> : <span className="type-table-cell">{r.source === 'own' ? `Uploaded by ${r.by}` : 'Order form'}</span>) },
            { id: 'at', label: 'Added On', priority: 'low', render: (r: { at: string }) => <span className="type-table-cell">{fmtDate(r.at)}</span> },
          ]}
          empty={<L.EmptyState icon="description" title="No documents yet" description={lc ? 'Documents the exporter shares appear here, tagged From exporter.' : 'Upload the shipment documents for this order.'} action={{ label: 'Shipment Documents', icon: 'upload', variant: 'primary', onClick: () => acts.run(o, 'documents') }} />}
        />
      ),
    },
    {
      id: 'drayoff', label: 'Dray Off', count: o.containers.filter((c) => c.drayOff).length || undefined,
      actions: [<L.Button key="dray" size="sm" variant="primary" icon="local_shipping" label={draySel.length ? `Dray Off (${draySel.length})` : 'Dray Off'}
        disabled={!draySel.length || o.status !== 'active'} disabledReason={o.status !== 'active' ? 'Activate the order first' : 'Select one or more gated-in containers'} onClick={() => setDrayOpen(true)} />],
      content: <DrayOffTab order={o} selected={draySel} onSelect={setDraySel} />,
    },
  ];

  const summary = (
    <L.DetailsCard title="Order Summary" icon="inventory_2" columns={4} items={[
      { label: 'Shipper', value: <a className="ca-link" href={listHref}>{shipper?.name}</a> },
      { label: 'Shipper Type', value: lc ? 'Levotrade Shipper (LC)' : 'My Shipper (NLC)' },
      {
        label: <span className="ca-label-new">Service Type <NewTag features={['services']} compact /></span>,
        value: <span className="ca-ro-checks">{['Clearance Agent', 'Freight Forwarding'].map((sv) => <L.CheckboxField key={sv} label={sv === 'Clearance Agent' ? 'Clearance Agent' : 'Freight Forwarder'} checked={o.serviceTypes.includes(sv)} disabled onChange={() => undefined} />)}</span>,
      },
      { label: 'Order Date', value: fmtDate(o.orderDate) },
      { label: 'Commodity Type', value: o.commodityCategory },
      { label: 'Packaging', value: `${o.packaging} · ${o.packagingType}` },
      { label: 'No. of Containers', value: String(o.containerCount) },
      { label: 'Destination', value: `${o.destinationPort}, ${o.destinationCountry}`, flag: countryCode(o.destinationCountry) },
      { label: 'Booking No.', value: o.booking?.bookingNo || '-' },
      { label: 'Shipping Line', value: line?.name || '-' },
      { label: 'Vessel · Voyage', value: vessel ? `${vessel.name} · ${o.vessel?.voyageNo}` : '-' },
      { label: 'Created Date', value: `${fmtDateTime(o.createdAt)} · ${o.createdBy}` },
      { label: 'Last Updated', value: `${fmtDateTime(o.updatedAt)} · ${o.updatedBy}` },
      { label: 'Notes', value: o.notes || '-', span: 2 },
    ]} />
  );

  const billing = o.status === 'active' && (stage === 'invoice' || stage === 'completed');
  return (
    <Shell width="detail">
      <L.PageHeader
        variant="detail"
        breadcrumb={[HOME, { label: 'Orders', href: ORDERS }, { label: shipper?.name || '', href: listHref }, { label: o.orderId }]}
        title={o.orderId}
        status={<span className="ca-title-tags">{kindTag(o.shipperKind)}<L.StatusBadge {...orderStatusBadge(o)} />{o.status === 'active' && allDrayedOff(o) ? <DrayedOffChip /> : o.status === 'active' && stage !== 'completed' ? <StateChip stage={stage} kind={o.shipperKind} /> : null}</span>}
        actions={[
          <L.MenuButton key="dc" variant="outline" icon="article" label="Documents" align="end"
            items={[
              { id: 'documents', label: 'Shipment Documents', icon: 'description' },
              { id: 'gatepass', label: 'Gate Pass', icon: 'article', disabled: !o.booking, disabledReason: 'Add booking info first' },
              { id: 'vgm', label: 'VGM Undertaking', icon: 'article', disabled: !o.booking, disabledReason: 'Add booking info first' },
            ]}
            onSelect={(x: string) => acts.run(o, x)} />,
          <L.Button key="ac" icon="history" label="Activity" onClick={() => nav(`${ORDERS}/${o.id}/activity`)} />,
          <L.Button key="ed" variant={billing ? 'secondary-outline' : 'primary'} icon="edit" label="Edit Order" onClick={() => nav(`${ORDERS}/${o.id}/edit`)} />,
          ...(billing ? [<L.Button key="bl" variant="primary" icon={stage === 'invoice' ? 'request_quote' : 'receipt_long'} label={stage === 'invoice' ? 'Open Billing' : 'View Billing'} onClick={() => nav(`/order-billings/${o.id}`)} />] : []),
        ]}
        onBack={() => (dirty ? setPendingTab('__back') : nav(listHref))}
        backLabel={`Back to ${shipper?.name || 'orders'}`}
      />
      {summary}
      <L.DetailTabs tabs={tabs} value={tab} onChange={(t: string) => goTab(t)} />
      <DrayOffDialog order={o} ids={draySel} open={drayOpen} onClose={() => setDrayOpen(false)} onDone={() => { setDrayOpen(false); setDraySel([]); }} />
      {acts.host}
      <DiscardConfirm open={!!pendingTab} onKeep={() => setPendingTab(null)}
        onDiscard={() => { const t = pendingTab!; setPendingTab(null); setDirty(false); if (t === '__back') nav(listHref); else setTab(t); }} />
    </Shell>
  );
}

export function OrderActivity({ module }: { module?: boolean }) {
  const { id } = useParams();
  const db = useDb();
  if (module) return <ActivityPage title="Activity" crumbs={[HOME, { label: 'Orders', href: ORDERS }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'orders')} />;
  const o = db.orders.find((x) => x.id === id);
  if (!o) return <NotFound module="Orders" href={ORDERS} />;
  const s = orderShipper(db, o);
  return <ActivityPage title="Activity" crumbs={[HOME, { label: 'Orders', href: ORDERS }, { label: s?.name || '', href: `${ORDERS}/shipper/${shipperRef(o.shipperKind, o.shipperId)}` }, { label: o.orderId, href: `${ORDERS}/${o.id}` }, { label: 'Activity' }]} entries={db.activity.filter((a) => a.module === 'orders' && a.recordId === o.id)} />;
}

