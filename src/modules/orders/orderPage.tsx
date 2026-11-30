import { useNavigate, useParams } from 'react-router-dom';
import { L } from '../../ds';
import { useDb } from '../../store/db';
import { countryCode, portLabel } from '../../store/orderRef';
import { ActivityPage, DetailPage, DetailsGrid, HOME, auditItems } from '../../engine/pages';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { NotFound } from '../common';
import { ORDERS, STEP_LABEL, STEP_PATH, kg, loadingLocationName, nextStep, orderShipper, shipperRef, stageBadge, stageOf, stepState, usd, type StepId } from './logic';
import { kindTag, useOrderActions } from './lists';
import { allDocuments } from './documents';

const dt = (iso?: string) => (iso ? fmtDate(iso) : '');
const cutoffText = (c?: string) => (c ? `${fmtDate(c.slice(0, 10))}${c.length > 10 ? ', ' + c.slice(11, 16) : ''}` : '');

export function OrderPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const acts = useOrderActions();
  const o = db.orders.find((x) => x.id === id);
  if (!o) return <NotFound module="Orders" href={ORDERS} />;
  const shipper = orderShipper(db, o);
  const stage = stageOf(o);
  const lc = o.shipperKind === 'LC';
  const listHref = `${ORDERS}/shipper/${shipperRef(o.shipperKind, o.shipperId)}`;
  const next = nextStep(o);
  const goStep = (s: StepId) => nav(`${ORDERS}/${o.id}/${STEP_PATH[s]}`);
  const stepAction = (s: StepId) => {
    const st = stepState(o, s);
    return [{ icon: st.done ? 'edit' : 'add', label: `${st.done ? 'Edit' : 'Add'} ${STEP_LABEL[s]}`, disabled: !st.ok, disabledReason: st.reason, onClick: () => goStep(s) }];
  };
  const line = db.lines.find((l) => l.id === o.booking?.lineId);
  const vessel = db.vessels.find((v) => v.id === o.vessel?.vesselId);
  const company = (cid: string) => db.companies.find((c) => c.id === cid)?.name || '—';
  const docs = allDocuments(o);

  const containerRows = o.containers.map((c) => ({
    id: c.id, no: c.containerNo, yard: db.yards.find((y) => y.id === c.yardId)?.title || '—', location: loadingLocationName(db, o, c.loadingLocation) || '—',
    trucker: company(c.companyId), driver: db.drivers.find((d) => d.id === c.driverId)?.name || '—', carrier: db.carriers.find((d) => d.id === c.carrierId)?.registration || '—',
    pickup: dt(c.pickupDate) || '—', loading: dt(c.loadingDate) || '—', gateIn: dt(c.gateInDate) || '—', tracked: !!(c.pickupDate && c.loadingDate && c.gateInDate),
  }));
  type CR = (typeof containerRows)[number];
  const emptyStep = (s: StepId, icon: string, text: string) => {
    const st = stepState(o, s);
    return <L.EmptyState icon={icon} title={`No ${STEP_LABEL[s].toLowerCase()} yet`} description={st.ok ? text : st.reason} action={st.ok ? { label: `Add ${STEP_LABEL[s]}`, icon: 'add', variant: 'primary', onClick: () => goStep(s) } : undefined} />;
  };

  const tabs = [
    {
      id: 'details', label: 'Order details',
      content: <DetailsGrid items={[
        { label: 'Order ID', value: <L.CopyText value={o.orderId} /> },
        { label: 'Shipper', value: <a className="ca-link" href={listHref}>{shipper?.name}</a> },
        { label: 'Shipper type', value: lc ? 'Levotrade Shipper (LC)' : 'My Shipper (NLC)' },
        { label: 'Service type', value: o.serviceTypes.join(', ') },
        { label: 'Commodity type', value: o.commodityCategory },
        ...(lc ? [] : [{ label: 'Commodities', value: o.commodityIds.map((c) => db.commodities.find((x) => x.id === c)?.name).filter(Boolean).join(', ') }]),
        { label: 'Packaging', value: `${o.packaging} · ${o.packagingType}` },
        { label: 'No. of containers', value: String(o.containerCount) },
        { label: 'Destination', value: `${o.destinationPort}, ${o.destinationCountry}`, flag: countryCode(o.destinationCountry) },
        { label: 'Order date', value: fmtDate(o.orderDate) },
        { label: 'Order status', value: <L.StatusBadge {...stageBadge(stage)} /> },
        { label: 'Status', value: <L.StatusBadge status={o.status} /> },
        { label: 'Notes', value: o.notes, span: 3 },
        ...auditItems(o),
      ]} />,
    },
    {
      id: 'booking', label: 'Booking info', count: o.containers.length, actions: stepAction('booking'),
      content: (
        <>
          {o.booking ? <DetailsGrid items={[
            { label: 'Booking No.', value: o.booking.bookingNo },
            { label: 'Shipping line', value: line?.name },
            { label: 'Booking date', value: fmtDate(o.booking.bookingDate) },
            { label: 'Booking document (CRO)', value: o.booking.cro?.name },
            { label: 'Containers', value: String(o.containers.length) },
            { label: lc ? 'Shared with exporter' : 'Saved', value: fmtDateTime(o.booking.savedAt) },
          ]} /> : null}
          <L.DataTableCard selectable={false} pageSize={10} rows={containerRows} searchPlaceholder="Search container"
            columns={[
              { id: 'no', label: 'Container No.', priority: 'high', minWidth: 150 },
              { id: 'yard', label: 'Empty yard', priority: 'medium', minWidth: 180 },
              { id: 'location', label: 'Loading location', priority: 'medium', minWidth: 200 },
              { id: 'trucker', label: 'Trucker', priority: 'high', minWidth: 180 },
              { id: 'driver', label: 'Driver', priority: 'medium' },
              { id: 'carrier', label: 'Carrier', priority: 'medium' },
            ]}
            empty={emptyStep('booking', 'directions_boat', 'Enter the booking number, shipping line and one section per container.')}
          />
        </>
      ),
    },
    {
      id: 'tracking', label: 'Tracking info', actions: stepAction('tracking'),
      content: (
        <L.DataTableCard selectable={false} pageSize={10} rows={containerRows} searchPlaceholder="Search container"
          tabs={[
            { id: 'all', label: 'All', count: containerRows.length },
            { id: 'done', label: 'Tracked', count: containerRows.filter((r) => r.tracked).length, filter: (r: CR) => r.tracked },
            { id: 'open', label: 'Missing dates', count: containerRows.filter((r) => !r.tracked).length, filter: (r: CR) => !r.tracked },
          ]}
          columns={[
            { id: 'no', label: 'Container No.', priority: 'high', minWidth: 150 },
            { id: 'pickup', label: 'Pick up date', priority: 'high' },
            { id: 'loading', label: 'Loading date', priority: 'high' },
            { id: 'gateIn', label: 'Gate in date', priority: 'high' },
            { id: 'st', label: 'Tracking', priority: 'medium', render: (r: CR) => <L.StatusBadge status={r.tracked ? 'active' : 'pending'} label={r.tracked ? 'Complete' : 'Missing dates'} /> },
          ]}
          empty={emptyStep('tracking', 'route', 'Containers appear here once booking info is saved.')}
        />
      ),
    },
    {
      id: 'vessel', label: 'Vessel info', actions: stepAction('vessel'),
      content: o.vessel ? <DetailsGrid items={[
        { label: 'Shipping line', value: line?.name },
        { label: 'Vessel name', value: vessel?.name },
        { label: 'Vessel type', value: vessel?.type },
        { label: 'Voyage No.', value: o.vessel.voyageNo },
        { label: 'Cut-off date & time', value: cutoffText(o.vessel.cutoff) },
        { label: 'ETA', value: fmtDate(o.vessel.eta) },
        { label: 'Port of departure', value: portLabel(o.vessel.port) },
        { label: 'Destination', value: `${o.destinationPort}, ${o.destinationCountry}`, flag: countryCode(o.destinationCountry) },
      ]} /> : <div className="ca-tab-empty">{emptyStep('vessel', 'directions_boat', 'Pick the vessel from the booking’s shipping line and enter the voyage.')}</div>,
    },
    ...(lc ? [{
      id: 'gd', label: 'GD info', actions: stepAction('gd'),
      content: (
        <>
          {o.gd ? <DetailsGrid items={[
            { label: 'GD Number', value: o.gd.gdNumber },
            { label: 'GD submission date', value: fmtDate(o.gd.gdDate) },
            { label: 'SD Number', value: o.gd.sdNumber },
            { label: 'BL Number', value: o.gd.blNumber },
            { label: 'Export value', value: usd(o.gd.exportValue) },
            { label: 'BL document', value: o.gd.blDoc?.name },
            { label: 'Total gross weight', value: o.exporter?.shared ? kg(o.exporter.totalGross) : 'Not shared by the exporter yet' },
            { label: 'No. of packages', value: o.exporter?.shared ? o.exporter.packages?.toLocaleString('en-US') : 'Not shared by the exporter yet' },
            { label: 'FI Numbers', value: o.exporter?.shared ? [o.exporter.fi1, o.exporter.fi2, o.exporter.fi3].filter(Boolean).join(', ') : 'Not shared by the exporter yet' },
          ]} /> : null}
          <L.DataTableCard selectable={false} pageSize={10} rows={o.gd ? o.containers.map((c) => { const x = o.exporter?.containers[c.containerNo]; return { id: c.id, no: c.containerNo, seal: x?.seal || '—', gross: x ? kg(x.gross) : '—', net: x ? kg(x.net) : '—', tare: x ? kg(x.tare) : '—', temp: x?.temperature || '—' }; }) : []}
            columns={[{ id: 'no', label: 'Container No.' }, { id: 'seal', label: 'Seal #' }, { id: 'gross', label: 'Gross weight', align: 'right' }, { id: 'net', label: 'Net weight', align: 'right' }, { id: 'tare', label: 'Tare weight', align: 'right' }, { id: 'temp', label: 'Temperature' }]}
            empty={emptyStep('gd', 'assignment', 'Enter the GD, SD and BL numbers. Weights and seals are fetched from the exporter.')}
          />
        </>
      ),
    }] : []),
    {
      id: 'documents', label: 'Shipment documents', count: docs.length,
      actions: [{ icon: 'upload', label: 'Shipment Documents', onClick: () => acts.run(o, 'documents') }],
      content: (
        <L.DataTableCard selectable={false} pageSize={10} searchPlaceholder="Search documents"
          rows={docs.map((d) => ({ id: d.id, type: d.type, name: d.name, source: d.fromExporter ? 'exporter' : d.own ? 'own' : 'form', at: d.at, by: d.by }))}
          columns={[
            { id: 'type', label: 'Document type', priority: 'high', minWidth: 200 },
            { id: 'name', label: 'File', priority: 'high', minWidth: 220 },
            { id: 'source', label: 'Source', priority: 'medium', render: (r: { source: string; by: string }) => (r.source === 'exporter' ? <L.Tag label="From exporter" kind="lc" /> : <span className="type-table-cell">{r.source === 'own' ? `Uploaded by ${r.by}` : 'Order form'}</span>) },
            { id: 'at', label: 'Added on', priority: 'low', render: (r: { at: string }) => <span className="type-table-cell">{fmtDate(r.at)}</span> },
          ]}
          empty={<L.EmptyState icon="description" title="No documents yet" description={lc ? 'Documents the exporter shares appear here, tagged From exporter.' : 'Upload the shipment documents for this order.'} action={{ label: 'Shipment Documents', icon: 'upload', variant: 'primary', onClick: () => acts.run(o, 'documents') }} />}
        />
      ),
    },
  ];

  const nextBtn = next
    ? (() => { const st = stepState(o, next); return <L.Button key="nx" variant="primary" icon="add" label={`Add ${STEP_LABEL[next]}`} disabled={!st.ok} disabledReason={st.reason} onClick={() => goStep(next)} />; })()
    : o.status === 'active' && (stage === 'invoice' || stage === 'completed')
      ? <L.Button key="bl" variant="primary" icon={stage === 'invoice' ? 'request_quote' : 'receipt_long'} label={stage === 'invoice' ? 'Open Billing' : 'View Billing'} onClick={() => nav(`/order-billings/${o.id}`)} />
      : null;
  return (
    <DetailPage
      title={o.orderId}
      crumbs={[HOME, { label: 'Orders', href: ORDERS }, { label: shipper?.name || '', href: listHref }, { label: o.orderId }]}
      status={<span className="ca-title-tags">{kindTag(o.shipperKind)}{o.status === 'inactive' ? <L.StatusBadge status="inactive" /> : <L.StatusBadge {...stageBadge(stage)} />}</span>}
      actions={[
        o.status === 'active'
          ? <L.Button key="tg" variant="danger-soft" icon="block" label="Deactivate" onClick={() => acts.run(o, 'toggle')} />
          : <L.Button key="tg" variant="success-soft" icon="toggle_on" label="Activate" onClick={() => acts.run(o, 'toggle')} />,
        <L.MenuButton key="dc" variant="outline" icon="description" label="Documents" align="end"
          items={[
            { id: 'documents', label: 'Shipment Documents', icon: 'description' },
            { id: 'gatepass', label: 'Gate Pass', icon: 'picture_as_pdf', disabled: !o.booking, disabledReason: 'Add booking info first' },
            { id: 'vgm', label: 'VGM Undertaking', icon: 'picture_as_pdf', disabled: !o.booking, disabledReason: 'Add booking info first' },
          ]}
          onSelect={(x: string) => acts.run(o, x)} />,
        <L.Button key="ac" icon="history" label="Activity" onClick={() => nav(`${ORDERS}/${o.id}/activity`)} />,
        nextBtn || <L.Button key="ed" variant="primary" icon="edit" label="Edit" onClick={() => nav(`${ORDERS}/${o.id}/edit`)} />,
      ]}
      overflow={nextBtn ? [{ id: 'edit', label: 'Edit order', icon: 'edit' }] : undefined}
      onOverflowSelect={() => nav(`${ORDERS}/${o.id}/edit`)}
      tabs={tabs}
    >
      {acts.host}
    </DetailPage>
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

