import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../ds';
import { useDb, diff } from '../store/db';
import type { Carrier, CarrierType, Driver, TruckingCompany } from '../store/types';
import { P } from '../app/nav';
import {
  ActivityPage, DetailPage, DetailsGrid, ExportButton, FormPage, HOME, ListPage, ModalForm, STATUS_TABS, auditItems,
  recordActions, statusCell, useSaving, type RowAction,
} from '../engine/pages';
import { F, Grid, Spacer, StatusF, cnicErr, fmtPhone, maskCnic, normPhone, phoneErr, req, useForm , PkPhone } from '../engine/form';
import { StatusConfirm } from '../engine/Confirm';
import { addActivity, meta, saveRecord, statusLabel, toggleStatus } from '../engine/records';
import { NewTag } from '../engine/newTag';
import { NotFound } from './common';

const TITLE = 'Carrier Management';
const MOD = 'carrier';
const crumbs = (extra: { label: string; href?: string }[] = []) => [HOME, { label: TITLE, href: P.carriers }, ...extra];
const typeTags = (t: CarrierType[]) => t.map((x) => ({ label: x, color: 'teal' }));

/* ================= Trucking companies list ================= */
function CompaniesList() {
  const db = useDb();
  const nav = useNavigate();
  const [toggle, setToggle] = useState<TruckingCompany | null>(null);
  const rows = db.companies.map((c) => {
    const cr = db.carriers.filter((x) => x.companyId === c.id);
    return {
      id: c.id, status: c.status, name: c.name, owned: !!c.owned, focal: c.focalPerson, contact: fmtPhone(c.contact), address: c.address,
      carriers: cr.length, drivers: db.drivers.filter((x) => x.companyId === c.id).length,
      types: Array.from(new Set(cr.flatMap((x) => x.types))).sort(), updated: c.updatedAt.slice(0, 10), rec: c,
    };
  });
  type Row = (typeof rows)[number];
  const actions = (r: Row): RowAction[] => [
    { id: 'view', label: 'View', icon: 'visibility' },
    { id: 'edit', label: 'Edit', icon: 'edit' },
    { id: 'sep', label: '', separator: true },
    r.status === 'active' ? { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true } : { id: 'toggle', label: 'Activate', icon: 'toggle_on' },
  ];
  const onAction = (r: Row, id: string) => {
    if (id === 'view') nav(`${P.carriers}/${r.id}`);
    if (id === 'edit') nav(`${P.carriers}/${r.id}/edit`);
    if (id === 'toggle') setToggle(r.rec);
  };
  return (
    <>
      <ListPage
        title={TITLE}
        loadingKey="companies"
        activityHref={`${P.carriers}/activity`}
        actions={[
          <ExportButton key="ex" fileName="trucking-companies" headers={['Company name', 'Focal person', 'Contact number', 'Office address', 'Carriers', 'Drivers', 'Status']}
            rows={() => rows.map((r) => [r.name, r.focal, r.contact, r.address, r.carriers, r.drivers, statusLabel(r.status)])} />,
          <L.Button key="add" variant="primary" icon="add" label="Add Trucking Company" onClick={() => nav(`${P.carriers}/new`)} />,
        ]}
        table={{
          rows,
          tabs: STATUS_TABS(rows),
          searchPlaceholder: 'Search company, focal person or contact',
          filters: [
            { id: 'types', label: 'Carrier Type', options: [{ value: '20ft', label: '20ft' }, { value: '40ft', label: '40ft' }] },
            { id: 'updated', label: 'Last Updated', type: 'daterange', icon: 'calendar' },
          ],
          columns: [
            {
              id: 'name', label: 'Company Name', priority: 'high', sticky: 'start', minWidth: 220, locked: true,
              render: (r: Row) => (
                <span className="ca-name-cell">
                  <a className="lt-link type-table-cell" href={`${P.carriers}/${r.id}`}>{r.name}</a>
                  {r.owned ? <L.Tag label="Owned" color="green" /> : null}
                </span>
              ),
            },
            { id: 'focal', label: 'Focal Person', priority: 'high' },
            { id: 'contact', label: 'Contact Number', priority: 'medium' },
            { id: 'types', label: 'Carrier Types', priority: 'medium', render: (r: Row) => (r.types.length ? <L.TagList items={typeTags(r.types as CarrierType[])} variant="outline" max={2} /> : <span className="lt-empty-dash">—</span>) },
            { id: 'carriers', label: 'Carriers', type: 'number', align: 'right', priority: 'medium' },
            { id: 'drivers', label: 'Drivers', type: 'number', align: 'right', priority: 'medium' },
            { id: 'status', label: 'Status', priority: 'high', sticky: 'end', width: 160, locked: true, render: statusCell<Row>((r) => ({ status: r.status }), actions, onAction) },
          ],
        }}
        empty={{ icon: 'local_shipping', title: 'No trucking companies yet', description: 'Add the trucking companies that move your containers, then their carriers and drivers.', actionLabel: 'Add Trucking Company', onAction: () => nav(`${P.carriers}/new`) }}
      />
      <CompanyToggle company={toggle} onDone={() => setToggle(null)} />
    </>
  );
}

function CompanyToggle({ company, onDone }: { company: TruckingCompany | null; onDone: () => void }) {
  return (
    <StatusConfirm
      open={!!company}
      activate={company?.status === 'inactive'}
      name={company?.name || ''}
      consequence={`${company?.name}’s carriers and drivers will no longer appear in order dropdowns. Their own status doesn’t change.`}
      onCancel={onDone}
      onConfirm={() => {
        const to = toggleStatus('companies', company!.id, MOD, company!.id, company!.name);
        toast.success(to === 'active' ? 'Trucking company activated' : 'Trucking company deactivated', company!.name);
        onDone();
      }}
    />
  );
}

/* ================= Add / Edit trucking company ================= */
type CompanyForm = { name: string; focalPerson: string; contact: string; address: string; owned: boolean; status: string };
const COMPANY_LABELS = { name: 'Company Name', focalPerson: 'Focal Person Name', contact: 'Contact Number', address: 'Office Address', owned: 'Owned', status: 'Status' };

function CompanyFormPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const existing = id ? db.companies.find((c) => c.id === id) : undefined;
  const { saving, run } = useSaving();
  const form = useForm<CompanyForm>(
    existing ? { name: existing.name, focalPerson: existing.focalPerson, contact: fmtPhone(existing.contact), address: existing.address, owned: !!existing.owned, status: existing.status }
      : { name: '', focalPerson: '', contact: '', address: '', owned: false, status: 'active' },
    (v) => ({
      name: req(v.name, 'Enter the company name'),
      focalPerson: req(v.focalPerson, 'Enter the focal person’s name'),
      contact: req(v.contact, 'Enter the contact number') || phoneErr(v.contact),
    }),
  );
  if (id && !existing) return <NotFound module={TITLE} href={P.carriers} />;
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    run(() => {
      const data = { name: v.name.trim(), focalPerson: v.focalPerson.trim(), contact: normPhone(v.contact), address: v.address.trim(), owned: v.owned, status: v.status as 'active' | 'inactive' };
      if (existing) {
        const rec = { ...existing, ...data, ...meta.touch() };
        saveRecord('companies', rec, false);
        const changes = diff(existing as unknown as Record<string, unknown>, rec as unknown as Record<string, unknown>, COMPANY_LABELS, (k, x) => (k === 'status' ? statusLabel(String(x)) : k === 'owned' ? (x ? 'Yes' : 'No') : k === 'contact' ? fmtPhone(String(x || '')) : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: rec.id, action: 'updated', text: `updated ${rec.name}`, changes });
        toast.success('Changes saved', rec.name);
        nav(`${P.carriers}/${rec.id}`);
      } else {
        const rec: TruckingCompany = { ...meta.create(), ...data };
        saveRecord('companies', rec, true);
        addActivity({ module: MOD, recordId: rec.id, action: 'created', text: `added trucking company ${rec.name}` });
        toast.success('Trucking company added', 'Add its carriers and drivers next.');
        nav(`${P.carriers}/${rec.id}?tab=carriers`);
      }
    });
  };
  const title = existing ? 'Edit Trucking Company' : 'Add Trucking Company';
  return (
    <FormPage title={title} crumbs={crumbs(existing ? [{ label: existing.name, href: `${P.carriers}/${existing.id}` }, { label: 'Edit' }] : [{ label: title }])}
      backTo={existing ? `${P.carriers}/${existing.id}` : P.carriers} dirty={form.dirty} saving={saving} onSave={save}>
      <L.FormSection icon="company" title="Company Details">
        <Grid>
          <F form={form} name="name" label="Company Name" required><L.TextInput placeholder="e.g. Al-Madina Goods Transport" /></F>
          <F form={form} name="focalPerson" label="Focal Person Name" required><L.TextInput placeholder="Full name" /></F>
          <F form={form} name="contact" label="Contact Number" required><PkPhone placeholder="+92 300 1234567" /></F>
        </Grid>
        <Grid>
          <StatusF form={form} />
          <F form={form} name="address" label="Office Address" qualifier="(optional)"><L.TextInput placeholder="Street, area, city" /></F>
          <div className="ca-field ca-field--check">
            <L.CheckboxField label={<span className="ca-label-new">Owned <NewTag features={['owned']} compact /></span>} checked={form.values.owned} onChange={(x: boolean) => form.set('owned')(x)} />
          </div>
        </Grid>
      </L.FormSection>
    </FormPage>
  );
}

/* ================= Company page ================= */
function CompanyPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const [toggle, setToggle] = useState<TruckingCompany | null>(null);
  const [carrierModal, setCarrierModal] = useState<{ open: boolean; rec?: Carrier }>({ open: false });
  const [driverModal, setDriverModal] = useState<{ open: boolean; rec?: Driver }>({ open: false });
  const [childToggle, setChildToggle] = useState<{ kind: 'carrier' | 'driver'; rec: Carrier | Driver } | null>(null);
  const c = db.companies.find((x) => x.id === id);
  if (!c) return <NotFound module={TITLE} href={P.carriers} />;
  const carriers = db.carriers.filter((x) => x.companyId === c.id);
  const drivers = db.drivers.filter((x) => x.companyId === c.id);

  const childActions = (r: { status: string }): RowAction[] => [
    { id: 'edit', label: 'Edit', icon: 'edit' },
    { id: 'sep', label: '', separator: true },
    r.status === 'active' ? { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true } : { id: 'toggle', label: 'Activate', icon: 'toggle_on' },
  ];
  const carrierRows = carriers.map((x) => ({ id: x.id, status: x.status, registration: x.registration, types: x.types.join(' '), typeList: x.types, added: x.createdAt.slice(0, 10), rec: x }));
  const driverRows = drivers.map((x) => ({ id: x.id, status: x.status, name: x.name, contact: fmtPhone(x.contact), cnic: x.cnic, rec: x }));
  type CR = (typeof carrierRows)[number];
  type DR = (typeof driverRows)[number];

  const tabs = [
    {
      id: 'details', label: 'Company Details',
      content: <DetailsGrid items={[
        { label: 'Company Name', value: c.name },
        { label: 'Focal Person Name', value: c.focalPerson },
        { label: 'Contact Number', value: fmtPhone(c.contact) },
        { label: 'Office Address', value: c.address, span: 2 },
        { label: 'Ownership', value: <span className="ca-label-new">{c.owned ? <L.Tag label="Owned" color="green" /> : 'Not owned'}<NewTag features={['owned']} compact /></span> },
        { label: 'Status', value: <L.StatusBadge status={c.status} /> },
        { label: 'Carriers', value: `${carriers.length} (${carriers.filter((x) => x.status === 'active').length} active)` },
        { label: 'Drivers', value: `${drivers.length} (${drivers.filter((x) => x.status === 'active').length} active)` },
        { label: 'Carrier Types', value: Array.from(new Set(carriers.flatMap((x) => x.types))).sort().join(', ') },
        ...auditItems(c),
      ]} />,
    },
    {
      id: 'carriers', label: 'Carriers', count: carriers.length,
      actions: [{ icon: 'add', label: 'Add Carrier', onClick: () => setCarrierModal({ open: true }) }],
      content: (
        <L.DataTableCard
          selectable={false} pageSize={10} rows={carrierRows} tabs={STATUS_TABS(carrierRows)} searchPlaceholder="Search registration number"
          filters={[{ id: 'typeList', label: 'Type / Capacity', options: [{ value: '20ft', label: '20ft' }, { value: '40ft', label: '40ft' }] }]}
          columns={[
            { id: 'registration', label: 'Registration Number', priority: 'high', minWidth: 200 },
            { id: 'typeList', label: 'Type / Capacity', priority: 'high', render: (r: CR) => <L.TagList items={typeTags(r.typeList)} variant="outline" max={2} /> },
            { id: 'added', label: 'Added On', priority: 'medium', render: (r: CR) => <span className="type-table-cell">{new Date(r.rec.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span> },
            { id: 'status', label: 'Status', sticky: 'end', width: 160, render: statusCell<CR>((r) => ({ status: r.status }), childActions, (r, a) => (a === 'edit' ? setCarrierModal({ open: true, rec: r.rec }) : setChildToggle({ kind: 'carrier', rec: r.rec }))) },
          ]}
          empty={<L.EmptyState icon="local_shipping" title="No carriers yet" description={`Add the trucks ${c.name} uses, with their registration number and type.`} action={{ label: 'Add Carrier', icon: 'add', onClick: () => setCarrierModal({ open: true }) }} />}
        />
      ),
    },
    {
      id: 'drivers', label: 'Drivers', count: drivers.length,
      actions: [{ icon: 'add', label: 'Add Driver', onClick: () => setDriverModal({ open: true }) }],
      content: (
        <L.DataTableCard
          selectable={false} pageSize={10} rows={driverRows} tabs={STATUS_TABS(driverRows)} searchPlaceholder="Search name, contact or CNIC"
          columns={[
            { id: 'name', label: 'Driver Full Name', priority: 'high', minWidth: 200 },
            { id: 'contact', label: 'Contact Number', priority: 'high' },
            { id: 'cnic', label: 'CNIC Number', priority: 'medium' },
            { id: 'status', label: 'Status', sticky: 'end', width: 160, render: statusCell<DR>((r) => ({ status: r.status }), childActions, (r, a) => (a === 'edit' ? setDriverModal({ open: true, rec: r.rec }) : setChildToggle({ kind: 'driver', rec: r.rec }))) },
          ]}
          empty={<L.EmptyState icon="person" title="No drivers yet" description={`Any driver of ${c.name} can drive any of its carriers.`} action={{ label: 'Add Driver', icon: 'add', onClick: () => setDriverModal({ open: true }) }} />}
        />
      ),
    },
  ];

  const childName = childToggle ? ('registration' in childToggle.rec ? childToggle.rec.registration : childToggle.rec.name) : '';
  return (
    <DetailPage
      title={c.name}
      crumbs={crumbs([{ label: c.name }])}
      status={{ status: c.status }}
      actions={recordActions({ active: c.status === 'active', onToggle: () => setToggle(c), onActivity: () => nav(`${P.carriers}/${c.id}/activity`), onEdit: () => nav(`${P.carriers}/${c.id}/edit`) })}
      tabs={tabs}
    >
      <CompanyToggle company={toggle} onDone={() => setToggle(null)} />
      {carrierModal.open ? <CarrierModal company={c} rec={carrierModal.rec} onClose={() => setCarrierModal({ open: false })} /> : null}
      {driverModal.open ? <DriverModal company={c} rec={driverModal.rec} onClose={() => setDriverModal({ open: false })} /> : null}
      <StatusConfirm
        open={!!childToggle}
        activate={childToggle?.rec.status === 'inactive'}
        name={childName}
        consequence={childToggle?.kind === 'carrier' ? `${childName} will no longer appear in the Carrier list on orders. Orders that already use it keep it.` : `${childName} will no longer appear in the Driver list on orders. Orders that already use this driver keep them.`}
        onCancel={() => setChildToggle(null)}
        onConfirm={() => {
          const kind = childToggle!.kind;
          const to = toggleStatus(kind === 'carrier' ? 'carriers' : 'drivers', childToggle!.rec.id, MOD, c.id, `${kind} ${childName}`);
          toast.success(`${kind === 'carrier' ? 'Carrier' : 'Driver'} ${to === 'active' ? 'activated' : 'deactivated'}`, childName);
          setChildToggle(null);
        }}
      />
    </DetailPage>
  );
}

/* ================= Carrier modal ================= */
function CarrierModal({ company, rec, onClose }: { company: TruckingCompany; rec?: Carrier; onClose: () => void }) {
  const db = useDb();
  const { saving, run } = useSaving();
  const form = useForm<{ registration: string; types: string[]; status: string }>(
    rec ? { registration: rec.registration, types: rec.types, status: rec.status } : { registration: '', types: [], status: 'active' },
    (v) => ({
      registration: req(v.registration, 'Enter the registration number'),
      types: req(v.types, 'Select at least one type / capacity'),
    }),
  );
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    const reg = v.registration.trim().toUpperCase();
    const dupe = db.carriers.find((x) => x.registration.toUpperCase() === reg && x.id !== rec?.id);
    if (dupe) { form.fail('registration', `A carrier with registration ${reg} already exists under ${db.companies.find((x) => x.id === dupe.companyId)?.name}`); return; }
    run(() => {
      const types = (['20ft', '40ft'] as CarrierType[]).filter((t) => v.types.includes(t));
      if (rec) {
        const next = { ...rec, registration: reg, types, status: v.status as 'active' | 'inactive', ...meta.touch() };
        saveRecord('carriers', next, false);
        const changes = diff(rec as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>, { registration: 'Registration number', types: 'Type / capacity', status: 'Status' }, (k, x) => (k === 'status' ? statusLabel(String(x)) : Array.isArray(x) ? x.join(', ') : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: company.id, action: 'updated', text: `updated carrier ${reg}`, changes });
        toast.success('Carrier updated', reg);
      } else {
        saveRecord('carriers', { ...meta.create(), companyId: company.id, registration: reg, types, status: v.status as 'active' | 'inactive' }, true);
        addActivity({ module: MOD, recordId: company.id, action: 'created', text: `added carrier ${reg} to ${company.name}` });
        toast.success('Carrier added', `${reg} · ${company.name}`);
      }
      onClose();
    });
  };
  return (
    <ModalForm open title={rec ? 'Edit Carrier' : 'Add Carrier'} description={company.name} dirty={form.dirty} saving={saving} onClose={onClose} onSave={save}>
      <Grid popup>
        <F form={form} name="registration" label="Carrier Registration Number" required><L.TextInput placeholder="e.g. JW-4521" /></F>
        <F form={form} name="types" label="Carrier Type / Capacity" required hint="Pick one or both"><L.MultiSelect options={['20ft', '40ft']} placeholder="Select type / capacity" /></F>
      </Grid>
      <Grid popup>
        <StatusF form={form} />
        <Spacer />
      </Grid>
    </ModalForm>
  );
}

/* ================= Driver modal ================= */
function DriverModal({ company, rec, onClose }: { company: TruckingCompany; rec?: Driver; onClose: () => void }) {
  const db = useDb();
  const { saving, run } = useSaving();
  const form = useForm<{ name: string; contact: string; cnic: string; status: string }>(
    rec ? { name: rec.name, contact: fmtPhone(rec.contact), cnic: rec.cnic, status: rec.status } : { name: '', contact: '', cnic: '', status: 'active' },
    (v) => ({
      name: req(v.name, 'Enter the driver’s full name'),
      contact: req(v.contact, 'Enter the contact number') || phoneErr(v.contact),
      cnic: req(v.cnic, 'Enter the CNIC number') || cnicErr(v.cnic),
    }),
  );
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    const dupe = db.drivers.find((x) => x.cnic === v.cnic.trim() && x.id !== rec?.id);
    if (dupe) { form.fail('cnic', `This CNIC is already registered to ${dupe.name} (${db.companies.find((x) => x.id === dupe.companyId)?.name})`); return; }
    run(() => {
      const data = { name: v.name.trim(), contact: normPhone(v.contact), cnic: v.cnic.trim(), status: v.status as 'active' | 'inactive' };
      if (rec) {
        const next = { ...rec, ...data, ...meta.touch() };
        saveRecord('drivers', next, false);
        const changes = diff(rec as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>, { name: 'Driver full name', contact: 'Contact number', cnic: 'CNIC number', status: 'Status' }, (k, x) => (k === 'status' ? statusLabel(String(x)) : k === 'contact' ? fmtPhone(String(x || '')) : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: company.id, action: 'updated', text: `updated driver ${data.name}`, changes });
        toast.success('Driver updated', data.name);
      } else {
        saveRecord('drivers', { ...meta.create(), companyId: company.id, ...data }, true);
        addActivity({ module: MOD, recordId: company.id, action: 'created', text: `added driver ${data.name} to ${company.name}` });
        toast.success('Driver added', `${data.name} · ${company.name}`);
      }
      onClose();
    });
  };
  return (
    <ModalForm open title={rec ? 'Edit Driver' : 'Add Driver'} description={company.name} dirty={form.dirty} saving={saving} onClose={onClose} onSave={save}>
      <Grid popup>
        <F form={form} name="name" label="Driver Full Name" required><L.TextInput placeholder="Full name as on CNIC" /></F>
        <F form={form} name="contact" label="Contact Number" required><PkPhone placeholder="+92 300 1234567" /></F>
      </Grid>
      <Grid popup>
        <F form={form} name="cnic" label="CNIC Number" required hint="Unique across all trucking companies">
          <CnicInput />
        </F>
        <StatusF form={form} />
      </Grid>
    </ModalForm>
  );
}

/** TextInput that formats 12345-1234567-1 while typing. */
export function CnicInput(props: { value?: string; onChange?: (v: string) => void; id?: string; invalid?: boolean; describedBy?: string; required?: boolean; readOnly?: boolean }) {
  return <L.TextInput {...props} inputMode="numeric" placeholder="12345-1234567-1" onChange={(v: string) => props.onChange?.(maskCnic(v))} />;
}

/* ================= Activity ================= */
function ModuleActivity() {
  const db = useDb();
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD)} />;
}
function CompanyActivity() {
  const { id } = useParams();
  const db = useDb();
  const c = db.companies.find((x) => x.id === id);
  if (!c) return <NotFound module={TITLE} href={P.carriers} />;
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: c.name, href: `${P.carriers}/${c.id}` }, { label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD && a.recordId === c.id)} />;
}

export const carrierRoutes = [
  { path: P.carriers, element: <CompaniesList /> },
  { path: `${P.carriers}/new`, element: <CompanyFormPage /> },
  { path: `${P.carriers}/activity`, element: <ModuleActivity /> },
  { path: `${P.carriers}/:id`, element: <CompanyPage /> },
  { path: `${P.carriers}/:id/edit`, element: <CompanyFormPage /> },
  { path: `${P.carriers}/:id/activity`, element: <CompanyActivity /> },
];
