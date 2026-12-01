import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../ds';
import { useDb, diff } from '../store/db';
import type { ShippingLine, Vessel, VesselType } from '../store/types';
import { P } from '../app/nav';
import { VESSEL_TYPES } from '../store/constants';
import { ActivityPage, DetailPage, DetailsGrid, ExportButton, FormPage, HOME, ListPage, ModalForm, STATUS_TABS, auditItems, recordActions, statusCell, useSaving, type RowAction } from '../engine/pages';
import { F, Grid, ReadOnlyF, Spacer, StatusF, emailErr, fmtPhone, normPhone, phoneErr, req, useForm , PkPhone } from '../engine/form';
import { StatusConfirm } from '../engine/Confirm';
import { addActivity, meta, saveRecord, statusLabel, toggleStatus } from '../engine/records';
import { random6 } from '../lib/format';
import { NotFound } from './common';

const TITLE = 'Shipping Line & Vessel';
const MOD = 'lines';
const crumbs = (extra: { label: string; href?: string }[] = []) => [HOME, { label: TITLE, href: P.lines }, ...extra];

function useToggle() {
  const [rec, setRec] = useState<ShippingLine | null>(null);
  const el = (
    <StatusConfirm
      open={!!rec}
      activate={rec?.status === 'inactive'}
      name={rec?.name || ''}
      consequence={`${rec?.name} will no longer be offered in Booking Info, and its vessels won’t be offered in Vessel Info. Orders that already use them don’t change.`}
      onCancel={() => setRec(null)}
      onConfirm={() => {
        const to = toggleStatus('lines', rec!.id, MOD, rec!.id, rec!.name);
        toast.success(to === 'active' ? 'Shipping line activated' : 'Shipping line deactivated', rec!.name);
        setRec(null);
      }}
    />
  );
  return { ask: setRec, el };
}

function LineList() {
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const rows = db.lines.map((l) => {
    const vs = db.vessels.filter((v) => v.lineId === l.id);
    return { id: l.id, status: l.status, name: l.name, lineId: l.lineId, focal: l.focalPerson, contact: fmtPhone(l.contact), email: l.email, vessels: vs.length, vesselTypes: Array.from(new Set(vs.map((v) => v.type))), rec: l };
  });
  type Row = (typeof rows)[number];
  const actions = (r: Row): RowAction[] => [
    { id: 'view', label: 'View', icon: 'visibility' }, { id: 'edit', label: 'Edit', icon: 'edit' }, { id: 'vessels', label: 'Vessels', icon: 'directions_boat' }, { id: 'sep', label: '', separator: true },
    r.status === 'active' ? { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true } : { id: 'toggle', label: 'Activate', icon: 'toggle_on' },
  ];
  const onAction = (r: Row, a: string) => (a === 'view' ? nav(`${P.lines}/${r.id}`) : a === 'edit' ? nav(`${P.lines}/${r.id}/edit`) : a === 'vessels' ? nav(`${P.lines}/${r.id}?tab=vessels`) : t.ask(r.rec));
  return (
    <>
      <ListPage
        title={TITLE}
        loadingKey="lines"
        activityHref={`${P.lines}/activity`}
        actions={[
          <ExportButton key="ex" fileName="shipping-lines" headers={['Shipping Line ID', 'Name', 'Focal person', 'Contact number', 'Email address', 'Vessels', 'Status']}
            rows={() => rows.map((r) => [r.lineId, r.name, r.focal, r.contact, r.email, r.vessels, statusLabel(r.status)])} />,
          <L.Button key="add" variant="primary" icon="add" label="Add Shipping Line" onClick={() => nav(`${P.lines}/new`)} />,
        ]}
        table={{
          rows,
          tabs: STATUS_TABS(rows),
          searchPlaceholder: 'Search line, ID or email',
          filters: [{ id: 'vesselTypes', label: 'Vessel Type', options: VESSEL_TYPES.map((v) => ({ value: v, label: v })) }],
          columns: [
            { id: 'name', label: 'Shipping Line', type: 'link', priority: 'high', sticky: 'start', minWidth: 240, locked: true, href: (r: Row) => `${P.lines}/${r.id}` },
            { id: 'lineId', label: 'Shipping Line ID', priority: 'high' },
            { id: 'focal', label: 'Focal Person', priority: 'medium' },
            { id: 'contact', label: 'Contact Number', priority: 'low' },
            { id: 'email', label: 'Email Address', priority: 'low' },
            { id: 'vessels', label: 'Vessels', type: 'number', align: 'right', priority: 'medium' },
            { id: 'status', label: 'Status', priority: 'high', sticky: 'end', width: 160, locked: true, render: statusCell<Row>((r) => ({ status: r.status }), actions, onAction) },
          ],
        }}
        empty={{ icon: 'directions_boat', title: 'No shipping lines yet', description: 'Add the lines that issue your bookings, then register their vessels.', actionLabel: 'Add Shipping Line', onAction: () => nav(`${P.lines}/new`) }}
      />
      {t.el}
    </>
  );
}

type LForm = { name: string; focalPerson: string; contact: string; email: string; remarks: string; status: string };
const LABELS = { name: 'Name', focalPerson: 'Focal Person Name', contact: 'Contact Number', email: 'Email Address', remarks: 'Remarks', status: 'Status' };

function LineForm() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const ex = id ? db.lines.find((c) => c.id === id) : undefined;
  const { saving, run } = useSaving();
  const form = useForm<LForm>(
    ex ? { name: ex.name, focalPerson: ex.focalPerson, contact: fmtPhone(ex.contact), email: ex.email, remarks: ex.remarks, status: ex.status }
      : { name: '', focalPerson: '', contact: '', email: '', remarks: '', status: 'active' },
    (v) => ({ name: req(v.name, 'Enter the shipping line name'), contact: phoneErr(v.contact), email: emailErr(v.email) }),
  );
  if (id && !ex) return <NotFound module={TITLE} href={P.lines} />;
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    const dupe = db.lines.find((l) => l.name.trim().toLowerCase() === v.name.trim().toLowerCase() && l.id !== ex?.id);
    if (dupe) { form.fail('name', `${dupe.name} is already in the directory (${dupe.lineId})`); return; }
    run(() => {
      const data = { name: v.name.trim(), focalPerson: v.focalPerson.trim(), contact: normPhone(v.contact), email: v.email.trim(), remarks: v.remarks.trim(), status: v.status as 'active' | 'inactive' };
      if (ex) {
        const rec = { ...ex, ...data, ...meta.touch() };
        saveRecord('lines', rec, false);
        const changes = diff(ex as unknown as Record<string, unknown>, rec as unknown as Record<string, unknown>, LABELS, (k, x) => (k === 'status' ? statusLabel(String(x)) : k === 'contact' ? fmtPhone(String(x || '')) : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: rec.id, action: 'updated', text: `updated ${rec.name}`, changes });
        toast.success('Changes saved', rec.name);
        nav(`${P.lines}/${rec.id}`);
      } else {
        let lineId = `LVCA-SLV-${random6()}`;
        while (db.lines.some((l) => l.lineId === lineId)) lineId = `LVCA-SLV-${random6()}`;
        const rec: ShippingLine = { ...meta.create(), ...data, lineId };
        saveRecord('lines', rec, true);
        addActivity({ module: MOD, recordId: rec.id, action: 'created', text: `added shipping line ${rec.name}` });
        toast.success('Shipping line added', `Shipping Line ID ${lineId}. Add its vessels next.`);
        nav(`${P.lines}/${rec.id}?tab=vessels`);
      }
    });
  };
  const title = ex ? 'Edit Shipping Line' : 'Add Shipping Line';
  return (
    <FormPage title={title} crumbs={crumbs(ex ? [{ label: ex.name, href: `${P.lines}/${ex.id}` }, { label: 'Edit' }] : [{ label: title }])} backTo={ex ? `${P.lines}/${ex.id}` : P.lines} dirty={form.dirty} saving={saving} onSave={save}>
      <L.FormSection icon="vessel" title="Shipping Line Details">
        <Grid>
          {ex ? <ReadOnlyF label="Shipping Line ID" value={ex.lineId} hint="Generated by the system" /> : null}
          <F form={form} name="name" label="Name" required><L.TextInput placeholder="e.g. Maersk Line" /></F>
          <F form={form} name="focalPerson" label="Focal Person Name"><L.TextInput placeholder="Full name" /></F>
          {ex ? null : <F form={form} name="contact" label="Contact Number"><PkPhone placeholder="+92 21 1234567" /></F>}
        </Grid>
        <Grid>
          {ex ? <F form={form} name="contact" label="Contact Number"><PkPhone placeholder="+92 21 1234567" /></F> : null}
          <F form={form} name="email" label="Email Address"><L.TextInput type="email" placeholder="bookings@line.com" /></F>
          <StatusF form={form} />
          {ex ? null : <F form={form} name="remarks" label="Remarks"><L.TextInput placeholder="Free notes" /></F>}
        </Grid>
        {ex ? (
          <Grid>
            <F form={form} name="remarks" label="Remarks"><L.TextInput placeholder="Free notes" /></F>
            <Spacer /><Spacer />
          </Grid>
        ) : null}
      </L.FormSection>
    </FormPage>
  );
}

function LinePage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const [modal, setModal] = useState<{ open: boolean; rec?: Vessel }>({ open: false });
  const [vt, setVt] = useState<Vessel | null>(null);
  const l = db.lines.find((x) => x.id === id);
  if (!l) return <NotFound module={TITLE} href={P.lines} />;
  const vessels = db.vessels.filter((v) => v.lineId === l.id);
  const rows = vessels.map((v) => ({ id: v.id, status: v.status, name: v.name, type: v.type, added: v.createdAt.slice(0, 10), rec: v }));
  type R = (typeof rows)[number];
  const acts = (r: R): RowAction[] => [
    { id: 'edit', label: 'Edit', icon: 'edit' }, { id: 'sep', label: '', separator: true },
    r.status === 'active' ? { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true } : { id: 'toggle', label: 'Activate', icon: 'toggle_on' },
  ];
  return (
    <DetailPage
      title={l.name}
      crumbs={crumbs([{ label: l.name }])}
      status={{ status: l.status }}
      actions={recordActions({ active: l.status === 'active', onToggle: () => t.ask(l), onActivity: () => nav(`${P.lines}/${l.id}/activity`), onEdit: () => nav(`${P.lines}/${l.id}/edit`) })}
      tabs={[
        {
          id: 'details', label: 'Shipping Line Details',
          content: <DetailsGrid items={[
            { label: 'Shipping Line ID', value: <L.CopyText value={l.lineId} /> },
            { label: 'Name', value: l.name },
            { label: 'Status', value: <L.StatusBadge status={l.status} /> },
            { label: 'Focal Person Name', value: l.focalPerson },
            { label: 'Contact Number', value: fmtPhone(l.contact) },
            { label: 'Email Address', value: l.email },
            { label: 'Vessels', value: `${vessels.length} (${vessels.filter((v) => v.status === 'active').length} active)` },
            { label: 'Remarks', value: l.remarks, span: 2 },
            ...auditItems(l),
          ]} />,
        },
        {
          id: 'vessels', label: 'Vessels', count: vessels.length,
          actions: [{ icon: 'add', label: 'Add Vessel', onClick: () => setModal({ open: true }) }],
          content: (
            <L.DataTableCard selectable={false} pageSize={10} rows={rows} tabs={STATUS_TABS(rows)} searchPlaceholder="Search vessel name"
              filters={[{ id: 'type', label: 'Vessel Type', options: VESSEL_TYPES.map((v) => ({ value: v, label: v })) }]}
              columns={[
                { id: 'name', label: 'Vessel Name', priority: 'high', minWidth: 220 },
                { id: 'type', label: 'Vessel Type', priority: 'high', render: (r: R) => <L.Tag label={r.type} variant="outline" color="navy" /> },
                { id: 'added', label: 'Added On', priority: 'medium', render: (r: R) => <span className="type-table-cell">{new Date(r.rec.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span> },
                { id: 'status', label: 'Status', sticky: 'end', width: 160, render: statusCell<R>((r) => ({ status: r.status }), acts, (r, a) => (a === 'edit' ? setModal({ open: true, rec: r.rec }) : setVt(r.rec))) },
              ]}
              empty={<L.EmptyState icon="directions_boat" title="No vessels yet" description={`Register ${l.name}’s vessels so they can be picked in Vessel Info.`} action={{ label: 'Add Vessel', icon: 'add', onClick: () => setModal({ open: true }) }} />}
            />
          ),
        },
      ]}
    >
      {t.el}
      {modal.open ? <VesselModal line={l} rec={modal.rec} onClose={() => setModal({ open: false })} /> : null}
      <StatusConfirm
        open={!!vt}
        activate={vt?.status === 'inactive'}
        name={vt?.name || ''}
        consequence={`${vt?.name} will no longer be offered in Vessel Info. Orders that already use it keep showing it.`}
        onCancel={() => setVt(null)}
        onConfirm={() => {
          const to = toggleStatus('vessels', vt!.id, MOD, l.id, `vessel ${vt!.name}`);
          toast.success(to === 'active' ? 'Vessel activated' : 'Vessel deactivated', vt!.name);
          setVt(null);
        }}
      />
    </DetailPage>
  );
}

export function VesselModal({ line, rec, onClose, onSaved }: { line: ShippingLine; rec?: Vessel; onClose: () => void; onSaved?: (v: Vessel) => void }) {
  const db = useDb();
  const { saving, run } = useSaving();
  const form = useForm<{ name: string; type: string; status: string }>(
    rec ? { name: rec.name, type: rec.type, status: rec.status } : { name: '', type: '', status: 'active' },
    (v) => ({ name: req(v.name, 'Enter the vessel name'), type: req(v.type, 'Select the vessel type') }),
  );
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    const dupe = db.vessels.find((x) => x.lineId === line.id && x.name.trim().toLowerCase() === v.name.trim().toLowerCase() && x.id !== rec?.id);
    if (dupe) { form.fail('name', `${dupe.name} is already registered under ${line.name}`); return; }
    run(() => {
      const data = { name: v.name.trim(), type: v.type as VesselType, status: v.status as 'active' | 'inactive' };
      if (rec) {
        const next = { ...rec, ...data, ...meta.touch() };
        saveRecord('vessels', next, false);
        const changes = diff(rec as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>, { name: 'Vessel name', type: 'Vessel type', status: 'Status' }, (k, x) => (k === 'status' ? statusLabel(String(x)) : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: line.id, action: 'updated', text: `updated vessel ${data.name}`, changes });
        toast.success('Vessel updated', data.name);
        onSaved?.(next);
      } else {
        const next: Vessel = { ...meta.create(), lineId: line.id, ...data };
        saveRecord('vessels', next, true);
        addActivity({ module: MOD, recordId: line.id, action: 'created', text: `added vessel ${data.name} to ${line.name}` });
        toast.success('Vessel added', `${data.name} · ${line.name}`);
        onSaved?.(next);
      }
      onClose();
    });
  };
  return (
    <ModalForm open title={rec ? 'Edit Vessel' : 'Add Vessel'} description={line.name} dirty={form.dirty} saving={saving} onClose={onClose} onSave={save}>
      <Grid popup>
        <F form={form} name="name" label="Vessel Name" required><L.TextInput placeholder="e.g. Maersk Kensington" /></F>
        <F form={form} name="type" label="Vessel Type" required><L.SelectInput placeholder="Select vessel type" options={[...VESSEL_TYPES]} /></F>
      </Grid>
      <Grid popup>
        <StatusF form={form} />
        <Spacer />
      </Grid>
    </ModalForm>
  );
}

function ModuleActivity() {
  const db = useDb();
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD)} />;
}
function RecordActivity() {
  const { id } = useParams();
  const db = useDb();
  const l = db.lines.find((x) => x.id === id);
  if (!l) return <NotFound module={TITLE} href={P.lines} />;
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: l.name, href: `${P.lines}/${l.id}` }, { label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD && a.recordId === l.id)} />;
}

export const lineRoutes = [
  { path: P.lines, element: <LineList /> },
  { path: `${P.lines}/new`, element: <LineForm /> },
  { path: `${P.lines}/activity`, element: <ModuleActivity /> },
  { path: `${P.lines}/:id`, element: <LinePage /> },
  { path: `${P.lines}/:id/edit`, element: <LineForm /> },
  { path: `${P.lines}/:id/activity`, element: <RecordActivity /> },
];
