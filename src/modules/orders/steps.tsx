import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, useParams } from 'react-router-dom';
import { L, toast } from '../../ds';
import { mutate, notify, useDb } from '../../store/db';
import type { Booking, ExporterShare, GdInfo, Order, OrderContainer, StoredFile, VesselInfo } from '../../store/types';
import { CONTAINER_NO, PORTS_OF_DEPARTURE, portLabel } from '../../store/orderRef';
import { useSaving } from '../../engine/pages';
import { Grid, ReadOnlyF, Spacer, focusField } from '../../engine/form';
import { addActivity, meta } from '../../engine/records';
import { fmtDate, todayISO, uid } from '../../lib/format';
import { VesselModal } from '../lines';
import { exporterShareFor } from '../../store/seedOrders';
import { ORDERS, STEP_LABEL, kg, loadingOptions, orderShipper, stageBadge, stageOf, stepState, type StepId } from './logic';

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

/** Props every step tab gets from the order page. */
export interface StepProps { order: Order; slot: HTMLElement | null; onDirty: (d: boolean) => void; goTab: (t: string, force?: boolean) => void }

/** A step form shown inside an order-page tab: Discard / Save sit on the tab bar (through `slot`). */
function StepFrame({ slot, dirty, saving, onSave, onDiscard, onDirty, overlays, children }: {
  slot: HTMLElement | null; dirty: boolean; saving: boolean; onSave: () => void; onDiscard: () => void; onDirty: (d: boolean) => void; overlays?: ReactNode; children: ReactNode;
}) {
  useEffect(() => { onDirty(dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <form className="ca-step ca-form__sections" onSubmit={(e) => { e.preventDefault(); onSave(); }} noValidate>
        {children}
        <button type="submit" hidden />
      </form>
      {slot ? createPortal(
        <>
          <L.Button size="sm" label="Discard" disabled={!dirty || saving} disabledReason="No changes to discard" onClick={onDiscard} />
          <L.Button size="sm" variant="primary" icon="tick" label="Save" loading={saving} onClick={onSave} />
        </>, slot) : null}
      {overlays}
    </>
  );
}
function Blocked({ step, reason, goTab }: { step: StepId; reason: string; goTab: (t: string) => void }) {
  return (
    <div className="ca-tab-empty">
      <L.EmptyState icon="lock" title={`${STEP_LABEL[step]} isn’t available yet`} description={reason}
        action={reason.includes('booking') ? { label: 'Go to Booking Info', icon: 'arrow_forward', onClick: () => goTab('booking') } : undefined} />
    </div>
  );
}
/** Old step URLs open the matching tab on the order page. */
export function StepRedirect({ tab }: { tab: string }) {
  const { id } = useParams();
  return <Navigate to={`${ORDERS}/${id}?tab=${tab}`} replace />;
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

export function BookingForm({ order: o, slot, onDirty, goTab }: StepProps) {
  const db = useDb();
  const shipper = orderShipper(db, o);
  const { saving, run } = useSaving();
  const e = useStepErrors();
  // No. of containers comes from the order form; one section per container.
  const count = o.containers.length || o.containerCount;
  const initial = {
    bookingNo: o.booking?.bookingNo || '', lineId: o.booking?.lineId || '', bookingDate: o.booking?.bookingDate || todayISO(), cro: o.booking?.cro || null,
    companyId: o.booking?.companyId || o.containers[0]?.companyId || '',
    containers: (o.containers.length ? o.containers.map(({ pickupDate: _a, loadingDate: _b, gateInDate: _c, ...c }) => c) : Array.from({ length: count }, emptyC)) as CForm[],
  };
  const [v, setV] = useState(initial);
  const [start] = useState(() => JSON.stringify(initial));
  const st = stepState(o, 'booking');
  if (!st.ok) return <Blocked step="booking" reason={st.reason!} goTab={goTab} />;
  const set = (patch: Partial<typeof v>) => setV({ ...v, ...patch });
  const setC = (i: number, patch: Partial<CForm>) => { set({ containers: v.containers.map((c, j) => (j === i ? { ...c, ...patch } : c)) }); Object.keys(patch).forEach((k) => e.clear(`c${i}.${k}`)); };
  const lines = db.lines.filter((l) => l.status === 'active' || l.id === v.lineId).map((l) => ({ value: l.id, label: l.name }));
  const yards = db.yards.filter((y) => y.status === 'active').map((y) => ({ value: y.id, label: `${y.title} (${y.code})` }));
  const companies = db.companies.filter((c) => c.status === 'active' || c.id === v.companyId).map((c) => ({ value: c.id, label: c.owned ? `${c.name} · Owned` : c.name }));
  const locations = loadingOptions(db, o.shipperKind, o.shipperId, v.containers.map((c) => c.loadingLocation));
  const drivers = db.drivers.filter((d) => d.companyId === v.companyId && (d.status === 'active' || v.containers.some((c) => c.driverId === d.id))).map((d) => ({ value: d.id, label: `${d.name} · ${d.cnic}` }));
  const carriers = db.carriers.filter((d) => d.companyId === v.companyId && (d.status === 'active' || v.containers.some((c) => c.carrierId === d.id))).map((d) => ({ value: d.id, label: `${d.registration} · ${d.types.join(', ')}` }));

  const errs: Errs = {
    bookingNo: !v.bookingNo.trim() ? 'Enter the booking number' : undefined,
    lineId: !v.lineId ? 'Select the shipping line' : undefined,
    bookingDate: !v.bookingDate ? 'Select the booking date' : v.bookingDate > todayISO() ? 'Booking date can’t be in the future' : undefined,
    companyId: !v.companyId ? 'Select the trucker' : undefined,
  };
  v.containers.forEach((c, i) => {
    const no = c.containerNo.trim();
    errs[`c${i}.containerNo`] = !no ? 'Enter the container number' : !CONTAINER_NO.test(no) ? 'Use 4 letters and 7 digits, for example MSKU1234567' : v.containers.findIndex((x) => x.containerNo.trim() === no) !== i ? 'This container number is already used above' : undefined;
    errs[`c${i}.yardId`] = !c.yardId ? 'Select the empty yard' : undefined;
    errs[`c${i}.loadingLocation`] = !c.loadingLocation ? 'Select the loading location' : undefined;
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
        return { ...c, companyId: v.companyId, containerNo: c.containerNo.trim(), ...(same ? { pickupDate: old!.pickupDate, loadingDate: old!.loadingDate, gateInDate: old!.gateInDate } : {}) };
      });
      const booking: Booking = { bookingNo: v.bookingNo.trim(), lineId: v.lineId, bookingDate: v.bookingDate, cro: v.cro, companyId: v.companyId, savedAt: new Date().toISOString() };
      const isNew = !o.booking;
      const company = (id?: string) => db.companies.find((c) => c.id === id)?.name;
      const changes = isNew ? undefined : [
        ...(o.booking!.bookingNo !== booking.bookingNo ? [{ field: 'Booking No.', from: o.booking!.bookingNo, to: booking.bookingNo }] : []),
        ...(o.booking!.lineId !== booking.lineId ? [{ field: 'Shipping Line', from: db.lines.find((l) => l.id === o.booking!.lineId)?.name, to: db.lines.find((l) => l.id === booking.lineId)?.name }] : []),
        ...(initial.companyId !== booking.companyId ? [{ field: 'Trucker', from: company(initial.companyId), to: company(booking.companyId) }] : []),
      ];
      const lc = o.shipperKind === 'LC';
      commit(o, { booking, containers, containerCount: containers.length, ...(o.booking && o.booking.lineId !== booking.lineId ? { vessel: null } : {}) },
        `${isNew ? 'added' : 'updated'} booking info ${booking.bookingNo}${lc ? ' and shared it with the exporter' : ''}`, changes);
      if (lc && isNew) notify({ module: 'clients', icon: 'inventory_2', message: `Booking info for ${o.orderId} is now visible to ${shipper?.name}`, href: `${ORDERS}/${o.id}?tab=booking`, moduleLabel: 'Orders' });
      toast.success(isNew ? 'Booking info added' : 'Booking info saved', lc ? `${o.orderId} is now visible in ${shipper?.name}’s workspace.` : o.orderId);
      if (isNew) goTab('tracking', true);
    });
  };

  return (
    <StepFrame slot={slot} dirty={JSON.stringify(v) !== start} saving={saving} onSave={save} onDiscard={() => setV(JSON.parse(start))} onDirty={onDirty}>
      <L.FormSection icon="document" title="Booking Details">
        <Grid>
          <Fld name="bookingNo" label="Booking No." required error={shown.bookingNo} touch={e.touch}><L.TextInput id="f-bookingNo" value={v.bookingNo} onChange={(x: string) => set({ bookingNo: x.toUpperCase() })} placeholder="From the shipping line" /></Fld>
          <Fld name="lineId" label="Shipping Line" required error={shown.lineId} touch={e.touch} hint={o.vessel ? 'Changing the line clears Vessel Info' : undefined}><L.SelectInput id="f-lineId" options={lines} value={v.lineId} onChange={(x: string) => set({ lineId: x })} placeholder="Select shipping line" /></Fld>
          <Fld name="bookingDate" label="Booking Date" required error={shown.bookingDate} touch={e.touch}><L.DatePicker id="f-bookingDate" value={v.bookingDate} onChange={(x: string) => set({ bookingDate: x })} /></Fld>
        </Grid>
        <Grid>
          <Fld name="cro" label="Booking Document (CRO)" touch={e.touch} hint="PDF or image"><FileSlot id="f-cro" value={v.cro} onChange={(f) => set({ cro: f })} /></Fld>
          <Fld name="companyId" label="Trucker" required error={shown.companyId} touch={e.touch} hint={`Moves all ${v.containers.length} container${v.containers.length === 1 ? '' : 's'} (from the order)`}>
            <L.SelectInput id="f-companyId" options={companies} value={v.companyId} placeholder="Select trucking company"
              onChange={(x: string) => { e.clear('companyId'); set({ companyId: x, containers: v.containers.map((c) => ({ ...c, companyId: x, ...(x !== v.companyId ? { driverId: '', carrierId: '' } : {}) })) }); }} />
          </Fld>
          <Spacer />
        </Grid>
      </L.FormSection>
      {v.containers.map((c, i) => {
        const k = (f: string) => `c${i}.${f}`;
        return (
          <L.FormSection key={c.id} icon="container" title={`Container ${i + 1}${c.containerNo ? ' · ' + c.containerNo : ''}`}
            actions={i === 0 && v.containers.length > 1 ? <L.Button size="sm" variant="on-dark" icon="content_copy" label="Use Yard and Location for All"
              onClick={() => set({ containers: v.containers.map((x, j) => (j === 0 ? x : { ...x, yardId: c.yardId, loadingLocation: c.loadingLocation })) })} /> : undefined}>
            <Grid>
              <Fld name={k('containerNo')} label="Container No." required error={shown[k('containerNo')]} touch={e.touch}><L.TextInput id={'f-' + k('containerNo')} value={c.containerNo} onChange={(x: string) => setC(i, { containerNo: x.toUpperCase().replace(/\s/g, '').slice(0, 11) })} placeholder="e.g. MSKU1234567" /></Fld>
              <Fld name={k('yardId')} label="Empty Yard" required error={shown[k('yardId')]} touch={e.touch} hint="From Container Pickup Locations"><L.SelectInput id={'f-' + k('yardId')} options={yards} value={c.yardId} onChange={(x: string) => setC(i, { yardId: x })} placeholder="Select empty yard" /></Fld>
              <Fld name={k('loadingLocation')} label="Loading Location" required error={shown[k('loadingLocation')]} touch={e.touch} hint={o.shipperKind === 'LC' ? 'Warehouses from the exporter’s profile' : 'Premises of this shipper'}><L.SelectInput id={'f-' + k('loadingLocation')} options={locations} value={c.loadingLocation} onChange={(x: string) => setC(i, { loadingLocation: x })} placeholder={locations.length ? 'Select loading location' : 'No premises yet'} /></Fld>
            </Grid>
            <Grid>
              <Fld name={k('driverId')} label="Driver" required error={shown[k('driverId')]} touch={e.touch} hint={v.companyId && !drivers.length ? 'This company has no active drivers' : undefined}><L.SelectInput id={'f-' + k('driverId')} options={drivers} disabled={!v.companyId} value={c.driverId} onChange={(x: string) => setC(i, { driverId: x })} placeholder={v.companyId ? 'Select driver' : 'Select the trucker first'} /></Fld>
              <Fld name={k('carrierId')} label="Carrier" required error={shown[k('carrierId')]} touch={e.touch} hint={v.companyId && !carriers.length ? 'This company has no active carriers' : undefined}><L.SelectInput id={'f-' + k('carrierId')} options={carriers} disabled={!v.companyId} value={c.carrierId} onChange={(x: string) => setC(i, { carrierId: x })} placeholder={v.companyId ? 'Select carrier' : 'Select the trucker first'} /></Fld>
              <Spacer />
            </Grid>
          </L.FormSection>
        );
      })}
    </StepFrame>
  );
}

/* ================= Tracking Info ================= */
export function TrackingForm({ order: o, slot, onDirty, goTab }: StepProps) {
  const { saving, run } = useSaving();
  const e = useStepErrors();
  const initial = o.containers.map((c) => ({ id: c.id, no: c.containerNo, pickupDate: c.pickupDate || '', loadingDate: c.loadingDate || '', gateInDate: c.gateInDate || '' }));
  const [rows, setRows] = useState(initial);
  const [start] = useState(() => JSON.stringify(initial));
  const st = stepState(o, 'tracking');
  if (!st.ok) return <Blocked step="tracking" reason={st.reason!} goTab={goTab} />;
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
    });
  };
  return (
    <StepFrame slot={slot} dirty={JSON.stringify(rows) !== start} saving={saving} onSave={save} onDiscard={() => setRows(JSON.parse(start))} onDirty={onDirty}>
      {rows.map((r, i) => {
        const k = (f: string) => `t${i}.${f}`;
        return (
          <L.FormSection key={r.id} icon="container" title={`Container ${i + 1} · ${r.no}`}>
            <Grid>
              <Fld name={k('pickupDate')} label="Pick Up Date" required error={shown[k('pickupDate')]} touch={e.touch} hint="Picked up from the empty yard"><L.DatePicker id={'f-' + k('pickupDate')} value={r.pickupDate} onChange={(x: string) => setR(i, { pickupDate: x })} /></Fld>
              <Fld name={k('loadingDate')} label="Loading Date" required error={shown[k('loadingDate')]} touch={e.touch}><L.DatePicker id={'f-' + k('loadingDate')} value={r.loadingDate} onChange={(x: string) => setR(i, { loadingDate: x })} /></Fld>
              <Fld name={k('gateInDate')} label="Gate In Date" required error={shown[k('gateInDate')]} touch={e.touch} hint="Entered the port / terminal gate"><L.DatePicker id={'f-' + k('gateInDate')} value={r.gateInDate} onChange={(x: string) => setR(i, { gateInDate: x })} /></Fld>
            </Grid>
          </L.FormSection>
        );
      })}
    </StepFrame>
  );
}

/* ================= Vessel Info ================= */
export function VesselForm({ order: o, slot, onDirty, goTab }: StepProps) {
  const db = useDb();
  const { saving, run } = useSaving();
  const e = useStepErrors();
  const initial = { vesselId: o.vessel?.vesselId || '', voyageNo: o.vessel?.voyageNo || '', eta: o.vessel?.eta || '', cutoff: o.vessel?.cutoff || '', port: o.vessel?.port || '' };
  const [v, setV] = useState(initial);
  const [start] = useState(() => JSON.stringify(initial));
  const [addOpen, setAddOpen] = useState(false);
  const st = stepState(o, 'vessel');
  if (!st.ok) return <Blocked step="vessel" reason={st.reason!} goTab={goTab} />;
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
    });
  };
  return (
    <StepFrame slot={slot} dirty={JSON.stringify(v) !== start} saving={saving} onSave={save} onDiscard={() => setV(JSON.parse(start))} onDirty={onDirty}
      overlays={addOpen && line ? <VesselModal line={line} onClose={() => setAddOpen(false)} onSaved={(nv) => set({ vesselId: nv.id })} /> : null}>
      {(
        <L.FormSection icon="vessel" title="Vessel and Voyage" actions={line ? <L.Button size="sm" variant="on-dark" icon="add" label="Add Vessel" onClick={() => setAddOpen(true)} /> : undefined}>
          <Grid>
            <ReadOnlyF label="Shipping Line" value={line?.name || ''} hint="From Booking Info" />
            <Fld name="vesselId" label="Vessel Name" required error={shown.vesselId} touch={e.touch} hint={vessels.length ? `Vessels registered under ${line?.name}` : 'No vessels yet — use Add Vessel'}>
              <L.SelectInput id="f-vesselId" options={vessels} value={v.vesselId} onChange={(x: string) => set({ vesselId: x })} placeholder="Select vessel" />
            </Fld>
            <Fld name="voyageNo" label="Voyage No." required error={shown.voyageNo} touch={e.touch}><L.TextInput id="f-voyageNo" value={v.voyageNo} onChange={(x: string) => set({ voyageNo: x })} placeholder="e.g. 247E" /></Fld>
          </Grid>
          <Grid>
            <Fld name="cutoff" label="Cut-off Date & Time" required error={shown.cutoff} touch={e.touch} hint="Cargo and container deadline"><L.DatePicker id="f-cutoff" time value={v.cutoff} onChange={(x: string) => set({ cutoff: x })} /></Fld>
            <Fld name="eta" label="ETA (Estimated Time of Arrival)" required error={shown.eta} touch={e.touch} hint={`At ${o.destinationPort}`}><L.DatePicker id="f-eta" value={v.eta} onChange={(x: string) => set({ eta: x })} /></Fld>
            <Fld name="port" label="Port of Departure" required error={shown.port} touch={e.touch}><L.SelectInput id="f-port" options={PORTS_OF_DEPARTURE} value={v.port} onChange={(x: string) => set({ port: x })} placeholder="Select port" /></Fld>
          </Grid>
        </L.FormSection>
      )}
    </StepFrame>
  );
}

/* ================= GD Info =================
   LC: the agent enters the GD fields; weights, seals and FI numbers are fetched from the exporter (read-only).
   NLC: there is no exporter workspace, so the agent enters everything except the container numbers. */
type CW = { seal: string; gross: number | null; net: number | null; tare: number | null; temperature: string };
export function GdForm({ order: o, slot, onDirty, goTab }: StepProps) {
  const db = useDb();
  const shipper = orderShipper(db, o);
  const { saving, run } = useSaving();
  const e = useStepErrors();
  const [fetching, setFetching] = useState(false);
  const lc = o.shipperKind === 'LC';
  const ex = o.exporter;
  const initial = {
    gdNumber: o.gd?.gdNumber || '', gdDate: o.gd?.gdDate || '', sdNumber: o.gd?.sdNumber || '', blNumber: o.gd?.blNumber || '', exportValue: o.gd?.exportValue ?? null, blDoc: o.gd?.blDoc || null,
    // NLC only: entered by the agent
    totalGross: ex?.totalGross ?? null, packages: ex?.packages ?? null, fi1: ex?.fi1 || '', fi2: ex?.fi2 || '', fi3: ex?.fi3 || '',
    weights: Object.fromEntries(o.containers.map((c) => { const x = ex?.containers[c.containerNo]; return [c.containerNo, { seal: x?.seal || '', gross: x?.gross ?? null, net: x?.net ?? null, tare: x?.tare ?? null, temperature: x?.temperature || '' }]; })) as Record<string, CW>,
  };
  const [v, setV] = useState(initial);
  const [start] = useState(() => JSON.stringify(initial));
  const st = stepState(o, 'gd');
  if (!st.ok) return <Blocked step="gd" reason={st.reason!} goTab={goTab} />;
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const setW = (no: string, p: Partial<CW>) => set({ weights: { ...v.weights, [no]: { ...v.weights[no], ...p } } });
  const shared = !!ex?.shared;
  const errs: Errs = {
    gdNumber: !v.gdNumber.trim() ? 'Enter the GD number' : undefined,
    gdDate: !v.gdDate ? 'Select the GD submission date' : v.gdDate > todayISO() ? 'Can’t be in the future' : undefined,
    blNumber: !v.blNumber.trim() ? 'Enter the BL number' : undefined,
    exportValue: !v.exportValue || v.exportValue <= 0 ? 'Enter the export value in USD' : undefined,
    blDoc: !v.blDoc ? 'Upload the BL document' : undefined,
  };
  if (!lc) o.containers.forEach((c) => {
    const w = v.weights[c.containerNo];
    if (w && w.net !== null && w.gross !== null && w.net > w.gross) errs[`w.${c.containerNo}.net`] = 'Net weight can’t be more than the gross weight';
  });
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
      const patch: Partial<Order> = { gd };
      if (!lc) {
        const containers: ExporterShare['containers'] = {};
        Object.entries(v.weights).forEach(([no, w]) => {
          if (w.seal || w.gross !== null || w.net !== null || w.tare !== null || w.temperature) containers[no] = { seal: w.seal.trim().toUpperCase(), gross: w.gross || 0, net: w.net || 0, tare: w.tare || 0, temperature: w.temperature.trim() };
        });
        patch.exporter = { shared: true, totalGross: v.totalGross ?? undefined, packages: v.packages ?? undefined, fi1: v.fi1.trim(), fi2: v.fi2.trim(), fi3: v.fi3.trim(), containers };
      }
      const { after } = commit(o, patch, `${o.gd ? 'updated' : 'added'} GD info ${gd.gdNumber}`);
      toast.success('GD info saved', lc && after === 'gd' ? 'The order stays at GD until the exporter shares the missing data.' : o.orderId);
    });
  };
  const fetched = (label: string, value: string | undefined) => (
    <div className="ca-field"><L.Field label={label} prefilled hint={shared ? 'From the exporter' : 'Not shared by the exporter yet'}><L.TextInput value={value || ''} readOnly placeholder="—" /></L.Field></div>
  );
  return (
    <StepFrame slot={slot} dirty={JSON.stringify(v) !== start} saving={saving} onSave={save} onDiscard={() => setV(JSON.parse(start))} onDirty={onDirty}>
      <L.FormSection icon="document" title="Goods Declaration">
        <Grid>
          <Fld name="gdNumber" label="GD Number" required error={shown.gdNumber} touch={e.touch}><L.TextInput id="f-gdNumber" value={v.gdNumber} onChange={(x: string) => set({ gdNumber: x })} placeholder="e.g. KPAF-EX-118204" /></Fld>
          <Fld name="gdDate" label="GD Submission Date" required error={shown.gdDate} touch={e.touch}><L.DatePicker id="f-gdDate" value={v.gdDate} onChange={(x: string) => set({ gdDate: x })} /></Fld>
          <Fld name="sdNumber" label="SD Number" touch={e.touch}><L.TextInput id="f-sdNumber" value={v.sdNumber} onChange={(x: string) => set({ sdNumber: x })} placeholder="Shipping declaration no." /></Fld>
        </Grid>
        <Grid>
          <Fld name="blNumber" label="BL Number" required error={shown.blNumber} touch={e.touch}><L.TextInput id="f-blNumber" value={v.blNumber} onChange={(x: string) => set({ blNumber: x })} placeholder="Bill of lading no." /></Fld>
          <Fld name="exportValue" label="Export Value (USD)" required error={shown.exportValue} touch={e.touch}><L.AmountInput id="f-exportValue" currency="USD" value={v.exportValue} onChange={(x: number | null) => set({ exportValue: x })} placeholder="0.00" /></Fld>
          <Fld name="blDoc" label="BL Document" required error={shown.blDoc} touch={e.touch}><FileSlot id="f-blDoc" value={v.blDoc} onChange={(f) => set({ blDoc: f })} invalid={!!shown.blDoc} /></Fld>
        </Grid>
      </L.FormSection>
      {lc ? (
        <L.FormSection icon="sync" title="From the Exporter’s Workspace"
          actions={<L.Button size="sm" variant="on-dark" icon="refresh" label={shared ? 'Fetch Again' : 'Fetch from Exporter'} loading={fetching} onClick={fetchAgain} />}>
          <Grid>
            {fetched('Total Gross Weight (kg)', shared ? kg(ex?.totalGross) : '')}
            {fetched('No. of Packages', shared ? ex?.packages?.toLocaleString('en-US') : '')}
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
              { id: 'no', label: 'Container No.' }, { id: 'seal', label: 'Seal #' }, { id: 'gross', label: 'Gross Weight', align: 'right' },
              { id: 'net', label: 'Net Weight', align: 'right' }, { id: 'tare', label: 'Tare Weight', align: 'right' }, { id: 'temp', label: 'Temperature' },
            ]}
            rows={o.containers.map((c) => { const x = ex?.containers[c.containerNo]; return { id: c.id, no: c.containerNo, seal: x?.seal || '—', gross: x ? kg(x.gross) : '—', net: x ? kg(x.net) : '—', tare: x ? kg(x.tare) : '—', temp: x?.temperature || '—' }; })}
          />
        </L.FormSection>
      ) : (
        <>
          <L.FormSection icon="inventory" title="Weights and FI Numbers">
            <Grid>
              <Fld name="totalGross" label="Total Gross Weight (kg)" touch={e.touch}><L.AmountInput id="f-totalGross" prefix="kg" value={v.totalGross} onChange={(x: number | null) => set({ totalGross: x })} /></Fld>
              <Fld name="packages" label="No. of Packages" touch={e.touch}><L.NumberInput id="f-packages" value={v.packages} onChange={(x: number | null) => set({ packages: x })} min={0} /></Fld>
              <Fld name="fi1" label="FI Number 1" touch={e.touch}><L.TextInput id="f-fi1" value={v.fi1} onChange={(x: string) => set({ fi1: x.toUpperCase() })} placeholder="e.g. FI-2026-4408" /></Fld>
            </Grid>
            <Grid>
              <Fld name="fi2" label="FI Number 2" touch={e.touch}><L.TextInput id="f-fi2" value={v.fi2} onChange={(x: string) => set({ fi2: x.toUpperCase() })} /></Fld>
              <Fld name="fi3" label="FI Number 3" touch={e.touch}><L.TextInput id="f-fi3" value={v.fi3} onChange={(x: string) => set({ fi3: x.toUpperCase() })} /></Fld>
              <Spacer />
            </Grid>
          </L.FormSection>
          {o.containers.map((c, i) => {
            const w = v.weights[c.containerNo];
            const k = (f: string) => `w.${c.containerNo}.${f}`;
            return (
              <L.FormSection key={c.id} icon="container" title={`Container ${i + 1} · ${c.containerNo}`}>
                <Grid>
                  <Fld name={k('seal')} label="Seal #" touch={e.touch}><L.TextInput id={'f-' + k('seal')} value={w.seal} onChange={(x: string) => setW(c.containerNo, { seal: x.toUpperCase() })} placeholder="e.g. SL784506" /></Fld>
                  <Fld name={k('gross')} label="Gross Weight (kg)" touch={e.touch}><L.AmountInput id={'f-' + k('gross')} prefix="kg" value={w.gross} onChange={(x: number | null) => setW(c.containerNo, { gross: x })} /></Fld>
                  <Fld name={k('net')} label="Net Weight (kg)" error={shown[k('net')]} touch={e.touch}><L.AmountInput id={'f-' + k('net')} prefix="kg" value={w.net} onChange={(x: number | null) => setW(c.containerNo, { net: x })} /></Fld>
                </Grid>
                <Grid>
                  <Fld name={k('tare')} label="Tare Weight (kg)" touch={e.touch}><L.AmountInput id={'f-' + k('tare')} prefix="kg" value={w.tare} onChange={(x: number | null) => setW(c.containerNo, { tare: x })} /></Fld>
                  <Fld name={k('temperature')} label="Temperature" touch={e.touch}><L.TextInput id={'f-' + k('temperature')} value={w.temperature} onChange={(x: string) => setW(c.containerNo, { temperature: x })} placeholder="e.g. -18 °C" /></Fld>
                  <Spacer />
                </Grid>
              </L.FormSection>
            );
          })}
        </>
      )}
    </StepFrame>
  );
}
