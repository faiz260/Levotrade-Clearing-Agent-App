import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../ds';
import { useDb, diff } from '../store/db';
import type { Yard } from '../store/types';
import { P } from '../app/nav';
import { PK_CITIES } from '../store/constants';
import { ActivityPage, DetailPage, DetailsGrid, ExportButton, FormPage, HOME, ListPage, STATUS_TABS, auditItems, recordActions, statusCell, useSaving, type RowAction } from '../engine/pages';
import { F, Grid, ReadOnlyF, Spacer, StatusF, fmtPhone, normPhone, phoneErr, req, useForm } from '../engine/form';
import { StatusConfirm } from '../engine/Confirm';
import { addActivity, meta, saveRecord, statusLabel, toggleStatus } from '../engine/records';
import { random6 } from '../lib/format';
import { NotFound } from './common';

const TITLE = 'Container Pickup Locations';
const MOD = 'pickup';
const crumbs = (extra: { label: string; href?: string }[] = []) => [HOME, { label: TITLE, href: P.pickup }, ...extra];

function useToggle() {
  const [rec, setRec] = useState<Yard | null>(null);
  const el = (
    <StatusConfirm
      open={!!rec}
      activate={rec?.status === 'inactive'}
      name={rec?.title || ''}
      consequence={`${rec?.title} will no longer be offered as the Empty Yard Pickup Location in Booking Info. Orders that already use it keep it.`}
      onCancel={() => setRec(null)}
      onConfirm={() => {
        const to = toggleStatus('yards', rec!.id, MOD, rec!.id, rec!.title);
        toast.success(to === 'active' ? 'Yard activated' : 'Yard deactivated', rec!.title);
        setRec(null);
      }}
    />
  );
  return { ask: setRec, el };
}

function YardList() {
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const rows = db.yards.map((y) => ({ id: y.id, status: y.status, title: y.title, yardId: y.yardId, code: y.code, city: y.city, address: y.address, focal: y.focalPerson, contact: fmtPhone(y.contact), rec: y }));
  type Row = (typeof rows)[number];
  const actions = (r: Row): RowAction[] => [
    { id: 'view', label: 'View', icon: 'visibility' }, { id: 'edit', label: 'Edit', icon: 'edit' }, { id: 'sep', label: '', separator: true },
    r.status === 'active' ? { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true } : { id: 'toggle', label: 'Activate', icon: 'toggle_on' },
  ];
  const onAction = (r: Row, a: string) => (a === 'view' ? nav(`${P.pickup}/${r.id}`) : a === 'edit' ? nav(`${P.pickup}/${r.id}/edit`) : t.ask(r.rec));
  const cities = Array.from(new Set(db.yards.map((y) => y.city))).sort();
  return (
    <>
      <ListPage
        title={TITLE}
        loadingKey="yards"
        activityHref={`${P.pickup}/activity`}
        actions={[
          <ExportButton key="ex" fileName="container-pickup-locations" headers={['Yard ID', 'Yard title', 'Yard code', 'City', 'Complete address', 'Focal person', 'Contact number', 'Status']}
            rows={() => rows.map((r) => [r.yardId, r.title, r.code, r.city, r.address, r.focal, r.contact, statusLabel(r.status)])} />,
          <L.Button key="add" variant="primary" icon="add" label="Add Yard" onClick={() => nav(`${P.pickup}/new`)} />,
        ]}
        table={{
          rows,
          tabs: STATUS_TABS(rows),
          searchPlaceholder: 'Search yard, code or address',
          filters: [{ id: 'city', label: 'City', options: cities.map((c) => ({ value: c, label: c })) }],
          columns: [
            { id: 'title', label: 'Yard title', type: 'link', priority: 'high', sticky: 'start', minWidth: 220, locked: true, href: (r: Row) => `${P.pickup}/${r.id}` },
            { id: 'yardId', label: 'Yard ID', priority: 'high' },
            { id: 'code', label: 'Yard code', priority: 'medium', render: (r: Row) => <L.Tag label={r.code} variant="gray" /> },
            { id: 'city', label: 'City', priority: 'high' },
            { id: 'address', label: 'Complete address', priority: 'low', minWidth: 240 },
            { id: 'focal', label: 'Focal person', priority: 'medium' },
            { id: 'contact', label: 'Contact number', priority: 'low' },
            { id: 'status', label: 'Status', priority: 'high', sticky: 'end', width: 160, locked: true, render: statusCell<Row>((r) => ({ status: r.status }), actions, onAction) },
          ],
        }}
        empty={{ icon: 'warehouse', title: 'No yards yet', description: 'Add the yards where empty containers are picked up.', actionLabel: 'Add Yard', onAction: () => nav(`${P.pickup}/new`) }}
      />
      {t.el}
    </>
  );
}

type YForm = { title: string; code: string; city: string; address: string; focalPerson: string; contact: string; status: string; remarks: string };
const LABELS = { title: 'Yard title', city: 'City', address: 'Complete address', focalPerson: 'Focal person name', contact: 'Contact number', status: 'Status', remarks: 'Remarks' };

function YardForm() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const ex = id ? db.yards.find((c) => c.id === id) : undefined;
  const { saving, run } = useSaving();
  const form = useForm<YForm>(
    ex ? { title: ex.title, code: ex.code, city: ex.city, address: ex.address, focalPerson: ex.focalPerson, contact: fmtPhone(ex.contact), status: ex.status, remarks: ex.remarks }
      : { title: '', code: '', city: '', address: '', focalPerson: '', contact: '', status: 'active', remarks: '' },
    (v) => ({
      title: req(v.title, 'Enter the yard title'),
      code: ex ? undefined : req(v.code, 'Enter a unique yard code') || (!/^[A-Z0-9]{2,8}$/.test(v.code) ? 'Use 2 to 8 letters or digits, for example KICT' : undefined),
      city: req(v.city, 'Select the city'),
      address: req(v.address, 'Enter the complete address'),
      focalPerson: req(v.focalPerson, 'Enter the focal person’s name'),
      contact: req(v.contact, 'Enter the contact number') || phoneErr(v.contact),
    }),
  );
  if (id && !ex) return <NotFound module={TITLE} href={P.pickup} />;
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    if (!ex) {
      const dupe = db.yards.find((y) => y.code === v.code);
      if (dupe) { form.fail('code', `Yard code ${v.code} is already used by ${dupe.title}`); return; }
    }
    run(() => {
      const data = { title: v.title.trim(), city: v.city, address: v.address.trim(), focalPerson: v.focalPerson.trim(), contact: normPhone(v.contact), status: v.status as 'active' | 'inactive', remarks: v.remarks.trim() };
      if (ex) {
        const rec = { ...ex, ...data, ...meta.touch() };
        saveRecord('yards', rec, false);
        const changes = diff(ex as unknown as Record<string, unknown>, rec as unknown as Record<string, unknown>, LABELS, (k, x) => (k === 'status' ? statusLabel(String(x)) : k === 'contact' ? fmtPhone(String(x || '')) : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: rec.id, action: 'updated', text: `updated ${rec.title}`, changes });
        toast.success('Changes saved', rec.title);
        nav(`${P.pickup}/${rec.id}`);
      } else {
        let yardId = `LVCA-${v.code}-${random6()}`;
        while (db.yards.some((y) => y.yardId === yardId)) yardId = `LVCA-${v.code}-${random6()}`;
        const rec: Yard = { ...meta.create(), ...data, code: v.code, country: 'Pakistan', yardId };
        saveRecord('yards', rec, true);
        addActivity({ module: MOD, recordId: rec.id, action: 'created', text: `added yard ${rec.title}` });
        toast.success('Yard added', `Yard ID ${yardId}`);
        nav(`${P.pickup}/${rec.id}`);
      }
    });
  };
  const title = ex ? 'Edit Yard' : 'Add Yard';
  return (
    <FormPage title={title} crumbs={crumbs(ex ? [{ label: ex.title, href: `${P.pickup}/${ex.id}` }, { label: 'Edit' }] : [{ label: title }])} backTo={ex ? `${P.pickup}/${ex.id}` : P.pickup} dirty={form.dirty} saving={saving} onSave={save}>
      <L.FormSection icon="location" title="Yard details">
        <Grid>
          {ex ? <ReadOnlyF label="Yard ID" value={ex.yardId} /> : null}
          <F form={form} name="title" label="Yard title" required><L.TextInput placeholder="e.g. KICT Empty Container Yard" /></F>
          {ex ? <ReadOnlyF label="Yard unique code" value={ex.code} hint="Can’t be changed after saving" />
            : <F form={form} name="code" label="Yard unique code" required hint="Letters or digits; can’t be changed later"><CodeText /></F>}
          {ex ? null : <F form={form} name="city" label="City" required><L.SelectInput placeholder="Select city" options={PK_CITIES} /></F>}
        </Grid>
        <Grid>
          <div className="ca-field"><L.Field label="Country" required hint="Filled automatically"><L.TextInput value="Pakistan" disabled /></L.Field></div>
          {ex ? <F form={form} name="city" label="City" required><L.SelectInput placeholder="Select city" options={PK_CITIES} /></F> : null}
          <F form={form} name="address" label="Complete address" required span={ex ? 1 : 2}><L.TextInput placeholder="Street, area, city" /></F>
        </Grid>
        <Grid>
          <F form={form} name="focalPerson" label="Focal person name" required><L.TextInput placeholder="Contact at the yard" /></F>
          <F form={form} name="contact" label="Contact number" required><L.TextInput type="tel" placeholder="+92 300 1234567" /></F>
          <StatusF form={form} />
        </Grid>
        <Grid>
          <F form={form} name="remarks" label="Remarks" span={2}><L.TextArea placeholder="Free notes, e.g. gate instructions" rows={3} /></F>
          <Spacer />
        </Grid>
      </L.FormSection>
    </FormPage>
  );
}

/** Upper-case code input. */
export function CodeText(props: { value?: string; onChange?: (v: string) => void; id?: string; invalid?: boolean; describedBy?: string; placeholder?: string; maxLength?: number; lettersOnly?: boolean }) {
  const { lettersOnly, ...rest } = props;
  return <L.TextInput {...rest} placeholder={props.placeholder || 'e.g. KICT'} onChange={(v: string) => props.onChange?.(v.replace(lettersOnly ? /[^A-Za-z]/g : /[^A-Za-z0-9]/g, '').toUpperCase().slice(0, props.maxLength || 8))} />;
}

function YardPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const y = db.yards.find((x) => x.id === id);
  if (!y) return <NotFound module={TITLE} href={P.pickup} />;
  return (
    <DetailPage
      title={y.title}
      crumbs={crumbs([{ label: y.title }])}
      status={{ status: y.status }}
      actions={recordActions({ active: y.status === 'active', onToggle: () => t.ask(y), onActivity: () => nav(`${P.pickup}/${y.id}/activity`), onEdit: () => nav(`${P.pickup}/${y.id}/edit`) })}
      tabs={[{
        id: 'details', label: 'Details',
        content: <DetailsGrid items={[
          { label: 'Yard ID', value: <L.CopyText value={y.yardId} /> },
          { label: 'Yard title', value: y.title },
          { label: 'Yard unique code', value: <L.Tag label={y.code} variant="gray" /> },
          { label: 'Country', value: 'Pakistan', flag: 'pk' },
          { label: 'City', value: y.city },
          { label: 'Complete address', value: y.address },
          { label: 'Focal person name', value: y.focalPerson },
          { label: 'Contact number', value: fmtPhone(y.contact) },
          { label: 'Status', value: <L.StatusBadge status={y.status} /> },
          { label: 'Remarks', value: y.remarks, span: 3 },
          ...auditItems(y),
        ]} />,
      }]}
    >
      {t.el}
    </DetailPage>
  );
}

function ModuleActivity() {
  const db = useDb();
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD)} />;
}
function RecordActivity() {
  const { id } = useParams();
  const db = useDb();
  const y = db.yards.find((x) => x.id === id);
  if (!y) return <NotFound module={TITLE} href={P.pickup} />;
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: y.title, href: `${P.pickup}/${y.id}` }, { label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD && a.recordId === y.id)} />;
}

export const yardRoutes = [
  { path: P.pickup, element: <YardList /> },
  { path: `${P.pickup}/new`, element: <YardForm /> },
  { path: `${P.pickup}/activity`, element: <ModuleActivity /> },
  { path: `${P.pickup}/:id`, element: <YardPage /> },
  { path: `${P.pickup}/:id/edit`, element: <YardForm /> },
  { path: `${P.pickup}/:id/activity`, element: <RecordActivity /> },
];
