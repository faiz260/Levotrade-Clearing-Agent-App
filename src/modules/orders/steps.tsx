import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../../ds';
import { mutate, notify, useDb } from '../../store/db';
import type { Booking, GdInfo, Order, OrderContainer, StoredFile, VesselInfo } from '../../store/types';
import { CONTAINER_NO, PORTS_OF_DEPARTURE, portLabel } from '../../store/orderRef';
import { FormPage, HOME, useSaving } from '../../engine/pages';
import { Grid, ReadOnlyF, Spacer, focusField } from '../../engine/form';
import { addActivity, meta } from '../../engine/records';
import { fmtDate, todayISO, uid } from '../../lib/format';
import { NotFound } from '../common';
import { VesselModal } from '../lines';
import { exporterShareFor } from '../../store/seedOrders';
import { ORDERS, STEP_LABEL, kg, loadingOptions, orderShipper, shipperRef, stageBadge, stageOf, stepState, type StepId } from './logic';

/* ---------- Shared bits ---------- */
type Errs = Record<string, string | undefined>;
function useStepErrors() {
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [extra, setExtra] = useState<Errs>({});
  return {
    show: (all: Errs) => { const out: Errs = {}; Object.keys({ ...all, ...extra }).forEach((k) => { const m = extra[k] || all[k]; if (m && (submitted || touched[k] || extra[k])) out[k] = m; }); return out; },
    touch: (k: string) => setTouched((t) => (t[k] ? t : { ...t, [k]: true })),
    fail: (k: string, m: string) => { setExtra((e) => ({ ...e, [k]: m })); focusField(k); },
    clear: (k: string) => setExtra((e) => (e[k] ? { ...e, [k]: undefined } : e)),
    submit: (all: Errs) => { setSubmitted(true); const first = Object.keys(all).find((k) => all[k]); if (first) { focusField(first); return false; } return true; },
  };
}
function Fld({ name, label, required, hint, error, touch, children, span }: { name: string; label: string; required?: boolean; hint?: string; error?: string; touch: (k: string) => void; children: ReactNode; span?: number }) {
  return (
    <div className="ca-field" onBlur={() => touch(name)} style={span ? { gridColumn: 'span ' + span } : undefined}>
      <L.Field label={label} required={required} hint={hint} error={error}>{children}</L.Field>
    </div>
  );
}

function useStepOrder(step: StepId) {
  const { id } = useParams();
  const db = useDb();
  const o = db.orders.find((x) => x.id === id);
  const shipper = o ? orderShipper(db, o) : null;
  const crumbs = o ? [HOME, { label: 'Orders', href: ORDERS }, { label: shipper?.name || '', href: `${ORDERS}/shipper/${shipperRef(o.shipperKind, o.shipperId)}` }, { label: o.orderId, href: `${ORDERS}/${o.id}` }, { label: STEP_LABEL[step] }] : [];
  return { db, o, shipper, crumbs };
}
function Blocked({ o, step, reason }: { o: Order; step: StepId; reason: string }) {
  const nav = useNavigate();
  return (
    <section className="lt-card ca-placeholder">
      <L.EmptyState icon="lock" title={`${STEP_LABEL[step]} isn’t available yet`} description={reason} action={{ label: 'Back to order', icon: 'arrow_back', onClick: () => nav(`${ORDERS}/${o.id}`) }} />
    </section>
  );
}
const commit = (o: Order, patch: Partial<Order>, text: string, changes?: { field: string; from?: string; to?: string }[]) => {
  const before = stageOf(o);
  const next = { ...o, ...patch, ...meta.touch() } as Order;
  const after = stageOf(next);
  mutate((d) => { d.orders = d.orders.map((x) => (x.id === o.id ? next : x)); });
  const ch = [...(changes || []), ...(before !== after ? [{ field: 'Status', from: stageBadge(before).label, to: stageBadge(after).label }] : [])];
  addActivity({ module: 'orders', recordId: o.id, action: 'updated', text, changes: ch.length ? ch : undefined });
  return { next, before, after };
};
/** Simulated upload: stores name and size only. */
function FileSlot({ id, value, onChange, invalid }: { id: string; value?: StoredFile | null; onChange: (f: StoredFile | null) => void; invalid?: boolean }) {
  return value
    ? <L.FileList files={[{ name: value.name, size: value.size, status: 'done' }]} columns={1} onRemove={() => onChange(null)} />
    : <L.UploadField id={id} invalid={invalid} accept=".pdf,image/*" onFile={(f: { name: string; size: number }) => onChange({ name: f.name, size: f.size })} />;
}

/* ================= Booking Info & Container details ================= */
type CForm = Omit<OrderContainer, 'pickupDate' | 'loadingDate' | 'gateInDate'>;
const emptyC = (): CForm => ({ id: uid('oc'), containerNo: '', yardId: '', loadingLocation: '', companyId: '', driverId: '', carrierId: '' });

export function BookingForm() {
  const { db, o, shipper, crumbs } = useStepOrder('booking');
  const nav = useNavigate();
  const { saving, run } = useSaving();
  const e = useStepErrors();
  const initial = o ? {
    bookingNo: o.booking?.bookingNo || '', lineId: o.booking?.lineId || '', bookingDate: o.booking?.bookingDate || todayISO(), cro: o.booking?.cro || null,
    count: o.containers.length || o.containerCount,
    containers: (o.containers.length ? o.containers.map(({ pickupDate: _a, loadingDate: _b, gateInDate: _c, ...c }) => c) : Array.from({ length: o.containerCount }, emptyC)) as CForm[],
  } : null;
  const [v, setV] = useState(initial);
  const [start] = useState(() => JSON.stringify(initial));
  if (!o || !v) return <NotFound module="Orders" href={ORDERS} />;
  const st = stepState(o, 'booking');
  const set = (patch: Partial<typeof v>) => setV({ ...v, ...patch });
  const setC = (i: number, patch: Partial<CForm>) => { set({ containers: v.containers.map((c, j) => (j === i ? { ...c, ...patch } : c)) }); Object.keys(patch).forEach((k) => e.clear(`c${i}.${k}`)); };
  const setCount = (n: number | null) => {
    const count = n || 0;
    const list = v.containers.slice(0, Math.max(count, 0));
    while (list.length < count && list.length < 50) list.push(emptyC());
    set({ count, containers: list });
  };
  const lines = db.lines.filter((l) => l.status === 'active' || l.id === v.lineId).map((l) => ({ value: l.id, label: l.name }));
  const yards = db.yards.filter((y) => y.status === 'active').map((y) => ({ value: y.id, label: `${y.title} (${y.code})` }));
  const companies = db.companies.filter((c) => c.status === 'active').map((c) => ({ value: c.id, label: c.name }));
  const locations = loadingOptions(db, o.shipperKind, o.shipperId, v.containers.map((c) => c.loadingLocation));

  const errs: Errs = {
    bookingNo: !v.bookingNo.trim() ? 'Enter the booking number' : undefined,
    lineId: !v.lineId ? 'Select the shipping line' : undefined,
    bookingDate: !v.bookingDate ? 'Select the booking date' : v.bookingDate > todayISO() ? 'Booking date can’t be in the future' : undefined,
    count: !v.count || v.count < 1 ? 'Enter at least 1 container' : v.count > 50 ? 'Enter 50 containers or fewer' : undefined,
  };
  v.containers.forEach((c, i) => {
    const no = c.containerNo.trim();
    errs[`c${i}.containerNo`] = !no ? 'Enter the container number' : !CONTAINER_NO.test(no) ? 'Use 4 letters and 7 digits, for example MSKU1234567' : v.containers.findIndex((x) => x.containerNo.trim() === no) !== i ? 'This container number is already used above' : undefined;
    errs[`c${i}.yardId`] = !c.yardId ? 'Select the empty yard' : undefined;
    errs[`c${i}.loadingLocation`] = !c.loadingLocation ? 'Select the loading location' : undefined;
    errs[`c${i}.companyId`] = !c.companyId ? 'Select the trucker' : undefined;
    errs[`c${i}.driverId`] = !c.driverId ? 'Select the driver' : undefined;
    errs[`c${i}.carrierId`] = !c.carrierId ? 'Select the carrier' : undefined;
  });
  const shown = e.show(errs);

  const save = () => {
    if (!e.submit(errs)) return;
    const clash = v.containers.map((c, i) => ({ i, other: db.orders.find((x) => x.id !== o.id && x.status === 'active' && stageOf(x) !== 'completed' && x.containers.some((y) => y.containerNo === c.containerNo.trim())) })).find((x) => x.other);
    if (clash) { e.fail(`c${clash.i}.containerNo`, `This container is already on open order ${clash.other!.orderId}`); return; }
    run(() => {
      const containers: OrderContainer[] = v.containers.map((c) => {
        const old = o.containers.find((x) => x.id === c.id);
        const same = old && old.containerNo === c.containerNo.trim();
        return { ...c, containerNo: c.containerNo.trim(), ...(same ? { pickupDate: old!.pickupDate, loadingDate: old!.loadingDate, gateInDate: old!.gateInDate } : {}) };
      });
      const booking: Booking = { bookingNo: v.bookingNo.trim(), lineId: v.lineId, bookingDate: v.bookingDate, cro: v.cro, savedAt: new Date().toISOString() };
      const isNew = !o.booking;
      const changes = isNew ? undefined : [
        ...(o.booking!.bookingNo !== booking.bookingNo ? [{ field: 'Booking No.', from: o.booking!.bookingNo, to: booking.bookingNo }] : []),
        ...(o.booking!.lineId !== booking.lineId ? [{ field: 'Shipping line', from: db.lines.find((l) => l.id === o.booking!.lineId)?.name, to: db.lines.find((l) => l.id === booking.lineId)?.name }] : []),
        ...(o.containers.length !== containers.length ? [{ field: 'Containers', from: String(o.containers.length), to: String(containers.length) }] : []),
      ];
      const lc = o.shipperKind === 'LC';
      commit(o, { booking, containers, containerCount: containers.length, ...(o.booking && o.booking.lineId !== booking.lineId ? { vessel: null } : {}) },
        `${isNew ? 'added' : 'updated'} booking info ${booking.bookingNo}${lc ? ' and shared it with the exporter' : ''}`, changes);
      if (lc && isNew) notify({ module: 'clients', icon: 'inventory_2', message: `Booking info for ${o.orderId} is now visible to ${shipper?.name}`, href: `${ORDERS}/${o.id}?tab=booking`, moduleLabel: 'Orders' });
      toast.success(isNew ? 'Booking info added' : 'Booking info saved', lc ? `${o.orderId} is now visible in ${shipper?.name}’s workspace.` : o.orderId);
      nav(`${ORDERS}/${o.id}?tab=booking`);
    });
  };

  return (
    <FormPage title="Booking Info" crumbs={crumbs} backTo={`${ORDERS}/${o.id}`} dirty={JSON.stringify(v) !== start} saving={saving} onSave={save}>
      {!st.ok ? <Blocked o={o} step="booking" reason={st.reason!} /> : <>
        <L.FormSection icon="document" title="Booking details">
          <Grid>
            <ReadOnlyF label="Order ID" value={o.orderId} />
            <Fld name="bookingNo" label="Booking No." required error={shown.bookingNo} touch={e.touch}><L.TextInput id="f-bookingNo" value={v.bookingNo} onChange={(x: string) => set({ bookingNo: x.toUpperCase() })} placeholder="From the shipping line" /></Fld>
            <Fld name="lineId" label="Shipping line" required error={shown.lineId} touch={e.touch} hint={o.vessel ? 'Changing the line clears Vessel Info' : undefined}><L.SelectInput id="f-lineId" options={lines} value={v.lineId} onChange={(x: string) => set({ lineId: x })} placeholder="Select shipping line" /></Fld>
          </Grid>
          <Grid>
            <Fld name="bookingDate" label="Booking date" required error={shown.bookingDate} touch={e.touch}><L.DatePicker id="f-bookingDate" value={v.bookingDate} onChange={(x: string) => set({ bookingDate: x })} /></Fld>
            <Fld name="cro" label="Booking document (CRO)" touch={e.touch} hint="PDF or image"><FileSlot id="f-cro" value={v.cro} onChange={(f) => set({ cro: f })} /></Fld>
            <Fld name="count" label="No. of containers" required error={shown.count} touch={e.touch} hint="One section per container below"><L.NumberInput id="f-count" value={v.count} onChange={setCount} min={1} max={50} stepper /></Fld>
          </Grid>
        </L.FormSection>
        {v.containers.map((c, i) => {
          const drivers = db.drivers.filter((d) => d.companyId === c.companyId && (d.status === 'active' || d.id === c.driverId)).map((d) => ({ value: d.id, label: `${d.name} · ${d.cnic}` }));
          const carriers = db.carriers.filter((d) => d.companyId === c.companyId && (d.status === 'active' || d.id === c.carrierId)).map((d) => ({ value: d.id, label: `${d.registration} · ${d.types.join(', ')}` }));
          const k = (f: string) => `c${i}.${f}`;
          return (
            <L.FormSection key={c.id} icon="container" title={`Container ${i + 1}${c.containerNo ? ' · ' + c.containerNo : ''}`}
              actions={i === 0 && v.containers.length > 1 ? <L.Button size="sm" variant="on-dark" icon="content_copy" label="Use yard, location and trucker for all"
                onClick={() => set({ containers: v.containers.map((x, j) => (j === 0 ? x : { ...x, yardId: c.yardId, loadingLocation: c.loadingLocation, ...(x.companyId !== c.companyId ? { companyId: c.companyId, driverId: '', carrierId: '' } : {}) })) })} /> : undefined}>
              <Grid>
                <Fld name={k('containerNo')} label="Container No." required error={shown[k('containerNo')]} touch={e.touch}><L.TextInput id={'f-' + k('containerNo')} value={c.containerNo} onChange={(x: string) => setC(i, { containerNo: x.toUpperCase().replace(/\s/g, '').slice(0, 11) })} placeholder="e.g. MSKU1234567" /></Fld>
                <Fld name={k('yardId')} label="Empty yard" required error={shown[k('yardId')]} touch={e.touch} hint="From Container Pickup Locations"><L.SelectInput id={'f-' + k('yardId')} options={yards} value={c.yardId} onChange={(x: string) => setC(i, { yardId: x })} placeholder="Select empty yard" /></Fld>
                <Fld name={k('loadingLocation')} label="Loading location" required error={shown[k('loadingLocation')]} touch={e.touch} hint={o.shipperKind === 'LC' ? 'Warehouses from the exporter’s profile' : 'Premises of this shipper'}><L.SelectInput id={'f-' + k('loadingLocation')} options={locations} value={c.loadingLocation} onChange={(x: string) => setC(i, { loadingLocation: x })} placeholder={locations.length ? 'Select loading location' : 'No premises yet'} /></Fld>
              </Grid>
              <Grid>
                <Fld name={k('companyId')} label="Trucker" required error={shown[k('companyId')]} touch={e.touch}><L.SelectInput id={'f-' + k('companyId')} options={companies} value={c.companyId} onChange={(x: string) => setC(i, { companyId: x, driverId: '', carrierId: '' })} placeholder="Select trucking company" /></Fld>
                <Fld name={k('driverId')} label="Driver" required error={shown[k('driverId')]} touch={e.touch} hint={c.companyId && !drivers.length ? 'This company has no active drivers' : undefined}><L.SelectInput id={'f-' + k('driverId')} options={drivers} disabled={!c.companyId} value={c.driverId} onChange={(x: string) => setC(i, { driverId: x })} placeholder={c.companyId ? 'Select driver' : 'Select the trucker first'} /></Fld>
                <Fld name={k('carrierId')} label="Carrier" required error={shown[k('carrierId')]} touch={e.touch} hint={c.companyId && !carriers.length ? 'This company has no active carriers' : undefined}><L.SelectInput id={'f-' + k('carrierId')} options={carriers} disabled={!c.companyId} value={c.carrierId} onChange={(x: string) => setC(i, { carrierId: x })} placeholder={c.companyId ? 'Select carrier' : 'Select the trucker first'} /></Fld>
              </Grid>
            </L.FormSection>
          );
        })}
      </>}
    </FormPage>
  );
}

/* ================= Tracking Info ================= */
export function TrackingForm() {
  const { o, crumbs } = useStepOrder('tracking');
  const nav = useNavigate();
  const { saving, run } = useSaving();
  const e = useStepErrors();
  const initial = o ? o.containers.map((c) => ({ id: c.id, no: c.containerNo, pickupDate: c.pickupDate || '', loadingDate: c.loadingDate || '', gateInDate: c.gateInDate || '' })) : [];
  const [rows, setRows] = useState(initial);
  const [start] = useState(() => JSON.stringify(initial));
  if (!o) return <NotFound module="Orders" href={ORDERS} />;
  const st = stepState(o, 'tracking');
  const today = todayISO();
  const errs: Errs = {};
  rows.forEach((r, i) => {
    const k = (f: string) => `t${i}.${f}`;
    errs[k('pickupDate')] = !r.pickupDate ? 'Select the pick up date' : r.pickupDate > today ? 'Pick up date can’t be in the future' : o.booking && r.pickupDate < o.booking.bookingDate ? `Can’t be before the booking date (${fmtDate(o.booking.bookingDate)})` : undefined;
    errs[k('loadingDate')] = !r.loadingDate ? 'Select the loading date' : r.pickupDate && r.loadingDate < r.pickupDate ? 'Can’t be before the pick up date' : r.loadingDate > today ? 'Loading date can’t be in the future' : undefined;
    errs[k('gateInDate')] = !r.gateInDate ? 'Select the gate in date' : r.loadingDate && r.gateInDate < r.loadingDate ? 'Can’t be before the loading date' : r.gateInDate > today ? 'Gate in date can’t be in the future' : undefined;
  });
  const shown = e.show(errs);
  const setR = (i: number, patch: Partial<(typeof rows)[number]>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = () => {
    if (!e.submit(errs)) return;
    run(() => {
      const containers = o.containers.map((c) => { const r = rows.find((x) => x.id === c.id)!; return { ...c, pickupDate: r.pickupDate, loadingDate: r.loadingDate, gateInDate: r.gateInDate }; });
      commit(o, { containers }, `${o.containers.some((c) => c.pickupDate) ? 'updated' : 'added'} tracking info for ${containers.length} container${containers.length > 1 ? 's' : ''}`);
      toast.success('Tracking info saved', o.shipperKind === 'LC' ? 'The exporter can see the container milestones.' : o.orderId);
      nav(`${ORDERS}/${o.id}?tab=tracking`);
    });
  };
  return (
    <FormPage title="Tracking Info" crumbs={crumbs} backTo={`${ORDERS}/${o.id}`} dirty={JSON.stringify(rows) !== start} saving={saving} onSave={save}>
      {!st.ok ? <Blocked o={o} step="tracking" reason={st.reason!} /> : rows.map((r, i) => {
        const k = (f: string) => `t${i}.${f}`;
        return (
          <L.FormSection key={r.id} icon="container" title={`Container ${i + 1} · ${r.no}`}>
            <Grid>
              <Fld name={k('pickupDate')} label="Pick up date" required error={shown[k('pickupDate')]} touch={e.touch} hint="Picked up from the empty yard"><L.DatePicker id={'f-' + k('pickupDate')} value={r.pickupDate} onChange={(x: string) => setR(i, { pickupDate: x })} /></Fld>
              <Fld name={k('loadingDate')} label="Loading date" required error={shown[k('loadingDate')]} touch={e.touch}><L.DatePicker id={'f-' + k('loadingDate')} value={r.loadingDate} onChange={(x: string) => setR(i, { loadingDate: x })} /></Fld>
              <Fld name={k('gateInDate')} label="Gate in date" required error={shown[k('gateInDate')]} touch={e.touch} hint="Entered the port / terminal gate"><L.DatePicker id={'f-' + k('gateInDate')} value={r.gateInDate} onChange={(x: string) => setR(i, { gateInDate: x })} /></Fld>
            </Grid>
          </L.FormSection>
        );
      })}
    </FormPage>
  );
}

/* ================= Vessel Info ================= */
export function VesselForm() {
  const { db, o, crumbs } = useStepOrder('vessel');
  const nav = useNavigate();
  const { saving, run } = useSaving();
  const e = useStepErrors();
  const initial = { vesselId: o?.vessel?.vesselId || '', voyageNo: o?.vessel?.voyageNo || '', eta: o?.vessel?.eta || '', cutoff: o?.vessel?.cutoff || '', port: o?.vessel?.port || '' };
  const [v, setV] = useState(initial);
  const [start] = useState(() => JSON.stringify(initial));
  const [addOpen, setAddOpen] = useState(false);
  if (!o) return <NotFound module="Orders" href={ORDERS} />;
  const st = stepState(o, 'vessel');
  const line = db.lines.find((l) => l.id === o.booking?.lineId);
  const vessels = db.vessels.filter((x) => x.lineId === line?.id && (x.status === 'active' || x.id === v.vesselId)).map((x) => ({ value: x.id, label: `${x.name} · ${x.type}` }));
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const errs: Errs = {
    vesselId: !v.vesselId ? 'Select the vessel' : undefined,
    voyageNo: !v.voyageNo.trim() ? 'Enter the voyage number' : undefined,
    cutoff: !v.cutoff ? 'Select the cut-off date and time' : !/T\d{2}:\d{2}/.test(v.cutoff) ? 'Pick a time as well' : undefined,
    eta: !v.eta ? 'Select the ETA' : v.cutoff && v.eta < v.cutoff.slice(0, 10) ? 'ETA can’t be before the cut-off date' : undefined,
    port: !v.port ? 'Select the port of departure' : undefined,
  };
  const shown = e.show(errs);
  const save = () => {
    if (!e.submit(errs)) return;
    run(() => {
      const vessel: VesselInfo = { vesselId: v.vesselId, voyageNo: v.voyageNo.trim().toUpperCase(), eta: v.eta, cutoff: v.cutoff, port: v.port as 'MBQ' | 'KPT' };
      const vname = db.vessels.find((x) => x.id === v.vesselId)?.name;
      const changes = o.vessel ? [
        ...(o.vessel.vesselId !== vessel.vesselId ? [{ field: 'Vessel', from: db.vessels.find((x) => x.id === o.vessel!.vesselId)?.name, to: vname }] : []),
        ...(o.vessel.voyageNo !== vessel.voyageNo ? [{ field: 'Voyage No.', from: o.vessel.voyageNo, to: vessel.voyageNo }] : []),
        ...(o.vessel.eta !== vessel.eta ? [{ field: 'ETA', from: fmtDate(o.vessel.eta), to: fmtDate(vessel.eta) }] : []),
        ...(o.vessel.port !== vessel.port ? [{ field: 'Port of departure', from: portLabel(o.vessel.port), to: portLabel(vessel.port) }] : []),
      ] : undefined;
      commit(o, { vessel }, `${o.vessel ? 'updated' : 'added'} vessel info · ${vname}, voyage ${vessel.voyageNo}`, changes);
      toast.success('Vessel info saved', `${vname} · voyage ${vessel.voyageNo}`);
      nav(`${ORDERS}/${o.id}?tab=vessel`);
    });
  };
  return (
    <FormPage title="Vessel Info" crumbs={crumbs} backTo={`${ORDERS}/${o.id}`} dirty={JSON.stringify(v) !== start} saving={saving} onSave={save}
      overlays={addOpen && line ? <VesselModal line={line} onClose={() => setAddOpen(false)} onSaved={(nv) => set({ vesselId: nv.id })} /> : null}>
      {!st.ok ? <Blocked o={o} step="vessel" reason={st.reason!} /> : (
        <L.FormSection icon="vessel" title="Vessel and voyage" actions={line ? <L.Button size="sm" variant="on-dark" icon="add" label="Add Vessel" onClick={() => setAddOpen(true)} /> : undefined}>
          <Grid>
            <ReadOnlyF label="Order ID" value={o.orderId} />
            <ReadOnlyF label="Shipping line" value={line?.name || ''} hint="From Booking Info" />
            <Fld name="vesselId" label="Vessel name" required error={shown.vesselId} touch={e.touch} hint={vessels.length ? `Vessels registered under ${line?.name}` : 'No vessels yet — use Add Vessel'}>
              <L.SelectInput id="f-vesselId" options={vessels} value={v.vesselId} onChange={(x: string) => set({ vesselId: x })} placeholder="Select vessel" />
            </Fld>
          </Grid>
          <Grid>
            <Fld name="voyageNo" label="Voyage No." required error={shown.voyageNo} touch={e.touch}><L.TextInput id="f-voyageNo" value={v.voyageNo} onChange={(x: string) => set({ voyageNo: x })} placeholder="e.g. 247E" /></Fld>
            <Fld name="cutoff" label="Cut-off date & time" required error={shown.cutoff} touch={e.touch} hint="Cargo and container deadline"><L.DatePicker id="f-cutoff" time value={v.cutoff} onChange={(x: string) => set({ cutoff: x })} /></Fld>
            <Fld name="eta" label="ETA (estimated time of arrival)" required error={shown.eta} touch={e.touch} hint={`At ${o.destinationPort}`}><L.DatePicker id="f-eta" value={v.eta} onChange={(x: string) => set({ eta: x })} /></Fld>
          </Grid>
          <Grid>
            <Fld name="port" label="Port of departure" required error={shown.port} touch={e.touch}><L.SelectInput id="f-port" options={PORTS_OF_DEPARTURE} value={v.port} onChange={(x: string) => set({ port: x })} placeholder="Select port" /></Fld>
            <Spacer /><Spacer />
          </Grid>
        </L.FormSection>
      )}
    </FormPage>
  );
}

/* ================= GD Info (LC only) ================= */
export function GdForm() {
  const { o, shipper, crumbs } = useStepOrder('gd');
  const nav = useNavigate();
  const { saving, run } = useSaving();
  const e = useStepErrors();
  const [fetching, setFetching] = useState(false);
  const initial = { gdNumber: o?.gd?.gdNumber || '', gdDate: o?.gd?.gdDate || '', sdNumber: o?.gd?.sdNumber || '', blNumber: o?.gd?.blNumber || '', exportValue: o?.gd?.exportValue ?? null, blDoc: o?.gd?.blDoc || null };
  const [v, setV] = useState(initial);
  const [start] = useState(() => JSON.stringify(initial));
  if (!o) return <NotFound module="Orders" href={ORDERS} />;
  const st = stepState(o, 'gd');
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const ex = o.exporter;
  const shared = !!ex?.shared;
  const errs: Errs = {
    gdNumber: !v.gdNumber.trim() ? 'Enter the GD number' : undefined,
    gdDate: !v.gdDate ? 'Select the GD submission date' : v.gdDate > todayISO() ? 'Can’t be in the future' : undefined,
    blNumber: !v.blNumber.trim() ? 'Enter the BL number' : undefined,
    exportValue: !v.exportValue || v.exportValue <= 0 ? 'Enter the export value in USD' : undefined,
    blDoc: !v.blDoc ? 'Upload the BL document' : undefined,
  };
  const shown = e.show(errs);
  const fetchAgain = () => {
    setFetching(true);
    setTimeout(() => {
      mutate((d) => { d.orders = d.orders.map((x) => (x.id === o.id ? { ...x, exporter: exporterShareFor(x.containers.map((c) => c.containerNo), x.orderId.length + x.containers.length) } : x)); });
      addActivity({ module: 'orders', recordId: o.id, action: 'updated', text: `fetched weights, seals and FI numbers from ${shipper?.name}’s workspace` });
      setFetching(false);
      toast.success('Exporter data fetched', `${shipper?.name} shared weights, seals and FI numbers.`);
    }, 1100);
  };
  const save = () => {
    if (!e.submit(errs)) return;
    run(() => {
      const gd: GdInfo = { gdNumber: v.gdNumber.trim().toUpperCase(), gdDate: v.gdDate, sdNumber: v.sdNumber.trim().toUpperCase(), blNumber: v.blNumber.trim().toUpperCase(), exportValue: v.exportValue, blDoc: v.blDoc };
      const { after } = commit(o, { gd }, `${o.gd ? 'updated' : 'added'} GD info ${gd.gdNumber}`);
      toast.success('GD info saved', after === 'gd' ? 'The order stays at GD Info until the exporter shares the missing data.' : `${o.orderId} moves to Invoice Charges.`);
      nav(`${ORDERS}/${o.id}?tab=gd`);
    });
  };
  const fetched = (label: string, value: string | undefined) => (
    <div className="ca-field"><L.Field label={label} prefilled hint={shared ? 'From the exporter' : 'Not shared by the exporter yet'}><L.TextInput value={value || ''} readOnly placeholder="—" /></L.Field></div>
  );
  return (
    <FormPage title="GD Info" crumbs={crumbs} backTo={`${ORDERS}/${o.id}`} dirty={JSON.stringify(v) !== start} saving={saving} onSave={save}>
      {!st.ok ? <Blocked o={o} step="gd" reason={st.reason!} /> : <>
        <L.FormSection icon="document" title="Goods Declaration">
          <Grid>
            <Fld name="gdNumber" label="GD Number" required error={shown.gdNumber} touch={e.touch}><L.TextInput id="f-gdNumber" value={v.gdNumber} onChange={(x: string) => set({ gdNumber: x })} placeholder="e.g. KPAF-EX-118204" /></Fld>
            <Fld name="gdDate" label="GD submission date" required error={shown.gdDate} touch={e.touch}><L.DatePicker id="f-gdDate" value={v.gdDate} onChange={(x: string) => set({ gdDate: x })} /></Fld>
            <Fld name="sdNumber" label="SD Number" touch={e.touch}><L.TextInput id="f-sdNumber" value={v.sdNumber} onChange={(x: string) => set({ sdNumber: x })} placeholder="Shipping declaration no." /></Fld>
          </Grid>
          <Grid>
            <Fld name="blNumber" label="BL Number" required error={shown.blNumber} touch={e.touch}><L.TextInput id="f-blNumber" value={v.blNumber} onChange={(x: string) => set({ blNumber: x })} placeholder="Bill of lading no." /></Fld>
            <Fld name="exportValue" label="Export value (USD)" required error={shown.exportValue} touch={e.touch}><L.AmountInput id="f-exportValue" currency="USD" value={v.exportValue} onChange={(x: number | null) => set({ exportValue: x })} placeholder="0.00" /></Fld>
            <Fld name="blDoc" label="BL document" required error={shown.blDoc} touch={e.touch}><FileSlot id="f-blDoc" value={v.blDoc} onChange={(f) => set({ blDoc: f })} invalid={!!shown.blDoc} /></Fld>
          </Grid>
        </L.FormSection>
        <L.FormSection icon="sync" title="From the exporter’s workspace"
          actions={<L.Button size="sm" variant="on-dark" icon="refresh" label={shared ? 'Fetch again' : 'Fetch from exporter'} loading={fetching} onClick={fetchAgain} />}>
          <Grid>
            {fetched('Total gross weight (kg)', shared ? kg(ex?.totalGross) : '')}
            {fetched('No. of packages', shared ? ex?.packages?.toLocaleString('en-US') : '')}
            {fetched('FI Number 1', shared ? ex?.fi1 : '')}
          </Grid>
          <Grid>
            {fetched('FI Number 2', shared ? ex?.fi2 || '—' : '')}
            {fetched('FI Number 3', shared ? ex?.fi3 || '—' : '')}
            <Spacer />
          </Grid>
          <L.DataTable
            selectable={false}
            density="single"
            columns={[
              { id: 'no', label: 'Container No.' }, { id: 'seal', label: 'Seal #' }, { id: 'gross', label: 'Gross weight', align: 'right' },
              { id: 'net', label: 'Net weight', align: 'right' }, { id: 'tare', label: 'Tare weight', align: 'right' }, { id: 'temp', label: 'Temperature' },
            ]}
            rows={o.containers.map((c) => { const x = ex?.containers[c.containerNo]; return { id: c.id, no: c.containerNo, seal: x?.seal || '—', gross: x ? kg(x.gross) : '—', net: x ? kg(x.net) : '—', tare: x ? kg(x.tare) : '—', temp: x?.temperature || '—' }; })}
          />
        </L.FormSection>
      </>}
    </FormPage>
  );
}

