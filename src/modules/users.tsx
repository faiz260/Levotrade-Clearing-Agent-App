import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../ds';
import { useDb, diff, mutate, notify } from '../store/db';
import type { StoredFile, User, UserStatus } from '../store/types';
import { P } from '../app/nav';
import { CURRENT_USER } from '../store/constants';
import { ActivityPage, DetailPage, DetailsGrid, ExportButton, FormPage, HOME, ListPage, auditItems, useSaving, type RowAction } from '../engine/pages';
import { F, Grid, ReadOnlyF, Spacer, cnicErr, emailErr, fmtPhone, normPhone, phoneErr, req, useForm , PkPhone } from '../engine/form';
import { ConfirmDialog, StatusConfirm } from '../engine/Confirm';
import { addActivity, meta, saveRecord, statusLabel } from '../engine/records';
import { PermissionMatrix } from './roles';
import { CnicInput } from './carriers';
import { fmtDate, fmtDateTime, uid } from '../lib/format';
import { NotFound } from './common';

const TITLE = 'Users';
const MOD = 'users';
const crumbs = (extra: { label: string; href?: string }[] = []) => [HOME, { label: 'User Management' }, { label: TITLE, href: P.users }, ...extra];
const OFFICES = ['Head Office, Karachi', 'Port Qasim Office', 'Lahore Branch', 'Sialkot Liaison Office'];
const badge = (s: UserStatus) => ({ status: s, label: s === 'pending' ? 'Pending setup' : undefined });
const isSelf = (u: User) => u.email === CURRENT_USER.email;

function sendSetupLink(u: User, resend: boolean) {
  const token = uid('t').replace('t_', '');
  mutate((d) => {
    d.users = d.users.map((x) => (x.id === u.id ? { ...x, setupToken: token, setupSentAt: new Date().toISOString() } : x));
  });
  addActivity({ module: MOD, recordId: u.id, action: 'email', text: `${resend ? 'resent' : 'sent'} the password setup link to ${u.email}` });
  return token;
}

/** Deactivate / Activate a user (never the own account). */
function useToggle() {
  const [rec, setRec] = useState<User | null>(null);
  const el = (
    <StatusConfirm
      open={!!rec}
      activate={rec?.status === 'inactive'}
      name={rec?.fullName || ''}
      consequence={`${rec?.fullName} won’t be able to sign in. Records they created stay in the system.`}
      onCancel={() => setRec(null)}
      onConfirm={() => {
        const u = rec!;
        const to: UserStatus = u.status === 'inactive' ? (u.password ? 'active' : 'pending') : 'inactive';
        mutate((d) => { d.users = d.users.map((x) => (x.id === u.id ? { ...x, status: to, ...meta.touch() } : x)); });
        addActivity({ module: MOD, recordId: u.id, action: to === 'inactive' ? 'disabled' : 'enabled', text: `${to === 'inactive' ? 'deactivated' : 'activated'} ${u.fullName}`, changes: [{ field: 'Account Status', from: statusLabel(u.status), to: statusLabel(to) }] });
        toast.success(to === 'inactive' ? 'User deactivated' : 'User activated', u.fullName);
        setRec(null);
      }}
    />
  );
  return { ask: setRec, el };
}

/* ================= List ================= */
function UserList() {
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const roleName = (id: string) => db.roles.find((r) => r.id === id)?.name || '—';
  const rows = db.users.map((u) => ({ id: u.id, status: u.status, name: u.fullName, email: u.email, designation: u.designation, role: roleName(u.roleId), roleId: u.roleId, employeeId: u.employeeId, phone: fmtPhone(u.phone), joining: u.joiningDate, rec: u }));
  type Row = (typeof rows)[number];
  const actions = (r: Row): RowAction[] => [
    { id: 'view', label: 'View', icon: 'visibility' },
    { id: 'edit', label: 'Edit', icon: 'edit' },
    ...(r.status === 'pending' ? [{ id: 'resend', label: 'Resend setup link', icon: 'mail' }] : []),
    { id: 'sep', label: '', separator: true },
    isSelf(r.rec)
      ? { id: 'toggle', label: 'Deactivate', icon: 'block', disabled: true, disabledReason: 'You can’t deactivate your own account' }
      : r.status === 'inactive' ? { id: 'toggle', label: 'Activate', icon: 'toggle_on' } : { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true },
  ];
  const onAction = (r: Row, a: string) => {
    if (a === 'view') nav(`${P.users}/${r.id}`);
    if (a === 'edit') nav(`${P.users}/${r.id}/edit`);
    if (a === 'resend') { sendSetupLink(r.rec, true); toast.success('Setup link sent', r.email); }
    if (a === 'toggle' && !isSelf(r.rec)) t.ask(r.rec);
  };
  const tabs = [
    { id: 'all', label: 'All', count: rows.length },
    { id: 'active', label: 'Active', count: rows.filter((r) => r.status === 'active').length, filter: (r: Row) => r.status === 'active' },
    { id: 'pending', label: 'Pending setup', count: rows.filter((r) => r.status === 'pending').length, filter: (r: Row) => r.status === 'pending' },
    { id: 'inactive', label: 'Inactive', count: rows.filter((r) => r.status === 'inactive').length, filter: (r: Row) => r.status === 'inactive' },
  ];
  return (
    <>
      <ListPage
        title={TITLE}
        crumbs={crumbs()}
        loadingKey="users"
        activityHref={`${P.users}/activity`}
        actions={[
          <ExportButton key="ex" fileName="users" headers={['Full name', 'Email', 'Phone', 'Designation', 'Role', 'Employee ID', 'Joining date', 'Account status']}
            rows={() => rows.map((r) => [r.name, r.email, r.phone, r.designation, r.role, r.employeeId, fmtDate(r.joining), statusLabel(r.status)])} />,
          <L.Button key="add" variant="primary" icon="person_add" label="Add User" onClick={() => nav(`${P.users}/new`)} />,
        ]}
        table={{
          rows,
          tabs,
          searchPlaceholder: 'Search name, email or employee ID',
          filters: [
            { id: 'roleId', label: 'System role', options: db.roles.map((r) => ({ value: r.id, label: r.name })) },
            { id: 'joining', label: 'Joining date', type: 'daterange', icon: 'calendar' },
          ],
          columns: [
            { id: 'name', label: 'Full name', type: 'link', priority: 'high', sticky: 'start', minWidth: 200, locked: true, href: (r: Row) => `${P.users}/${r.id}` },
            { id: 'email', label: 'Email address', priority: 'high', minWidth: 220 },
            { id: 'designation', label: 'Official designation', priority: 'medium' },
            { id: 'role', label: 'System role', priority: 'high', render: (r: Row) => <L.Tag label={r.role} variant="outline" color="purple" /> },
            { id: 'employeeId', label: 'Employee ID', priority: 'low' },
            { id: 'status', label: 'Account status', priority: 'high', sticky: 'end', width: 190, locked: true, render: (r: Row) => (
              <div className="lt-cell-status"><L.StatusBadge {...badge(r.status)} /><L.RowActionsButton actions={actions(r)} onAction={(a: string) => onAction(r, a)} /></div>
            ) },
          ],
        }}
        empty={{ icon: 'group', title: 'No users yet', description: 'Add the people who work in this workspace. Each gets a password setup link by email.', actionLabel: 'Add User', onAction: () => nav(`${P.users}/new`) }}
      />
      {t.el}
    </>
  );
}

/* ================= Add / Edit ================= */
type UForm = { fullName: string; email: string; phone: string; designation: string; cnic: string; roleId: string; joiningDate: string; employeeId: string; premises: string; status: string; signature: (StoredFile & { status?: string }) | null };
const LABELS = { fullName: 'Full name', email: 'Email address', phone: 'Phone number', designation: 'Official designation', cnic: 'CNIC (National ID)', roleId: 'System role', joiningDate: 'Joining date', employeeId: 'Employee ID', premises: 'Assigned premises', signature: 'Authorized signature' };

function UserForm() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const ex = id ? db.users.find((u) => u.id === id) : undefined;
  const { saving, run } = useSaving();
  const self = ex ? isSelf(ex) : false;
  const form = useForm<UForm>(
    ex ? { fullName: ex.fullName, email: ex.email, phone: fmtPhone(ex.phone), designation: ex.designation, cnic: ex.cnic, roleId: ex.roleId, joiningDate: ex.joiningDate, employeeId: ex.employeeId, premises: ex.premises, status: ex.status === 'inactive' ? 'inactive' : 'active', signature: ex.signature || null }
      : { fullName: '', email: '', phone: '', designation: '', cnic: '', roleId: '', joiningDate: '', employeeId: '', premises: '', status: 'active', signature: null },
    (v) => ({
      fullName: req(v.fullName, 'Enter the full name'),
      email: req(v.email, 'Enter the email address') || emailErr(v.email),
      phone: req(v.phone, 'Enter the phone number') || phoneErr(v.phone, 'phone number'),
      designation: req(v.designation, 'Enter the official designation'),
      cnic: req(v.cnic, 'Enter the CNIC') || cnicErr(v.cnic),
      roleId: req(v.roleId, 'Select one role'),
      joiningDate: req(v.joiningDate, 'Select the joining date'),
      employeeId: req(v.employeeId, 'Enter the employee ID'),
    }),
  );
  if (id && !ex) return <NotFound module={TITLE} href={P.users} />;
  const role = db.roles.find((r) => r.id === form.values.roleId);
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    const email = v.email.trim().toLowerCase();
    const dupe = db.users.find((u) => u.email.toLowerCase() === email && u.id !== ex?.id);
    if (dupe) { form.fail('email', `${dupe.fullName} already uses this email. Each user needs their own email address.`); return; }
    run(() => {
      const data = {
        fullName: v.fullName.trim(), email, phone: normPhone(v.phone), designation: v.designation.trim(), cnic: v.cnic.trim(), roleId: v.roleId,
        joiningDate: v.joiningDate, employeeId: v.employeeId.trim(), premises: v.premises, signature: v.signature ? { name: v.signature.name, size: v.signature.size } : null,
      };
      if (ex) {
        const status: UserStatus = v.status === 'inactive' && !self ? 'inactive' : ex.status === 'inactive' ? (ex.password ? 'active' : 'pending') : ex.status;
        const rec: User = { ...ex, ...data, status, ...meta.touch() };
        saveRecord('users', rec, false);
        const changes = diff(ex as unknown as Record<string, unknown>, rec as unknown as Record<string, unknown>, { ...LABELS, status: 'Account Status' },
          (k, x) => (k === 'status' ? statusLabel(String(x)) : k === 'roleId' ? (db.roles.find((r) => r.id === x)?.name || '') : k === 'phone' ? fmtPhone(String(x || '')) : k === 'joiningDate' ? fmtDate(String(x || '')) : k === 'signature' ? ((x as StoredFile | null)?.name || '') : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: rec.id, action: 'updated', text: `updated ${rec.fullName}`, changes });
        toast.success('Changes saved', rec.fullName);
        nav(`${P.users}/${rec.id}`);
      } else {
        const created = meta.create();
        const rec: User = { ...created, ...data, status: v.status === 'inactive' ? 'inactive' : 'pending' };
        saveRecord('users', rec, true);
        addActivity({ module: MOD, recordId: rec.id, action: 'created', text: `added user ${rec.fullName} with role ${role?.name}` });
        if (rec.status === 'pending') {
          sendSetupLink(rec, false);
          notify({ module: 'access', icon: 'mail', message: `Password setup link sent to ${rec.email}`, href: `${P.users}/${rec.id}`, moduleLabel: 'Users' });
          toast.success('User added', `A password setup link was sent to ${rec.email}.`);
        } else toast.success('User added', `${rec.fullName} is inactive. Activate them to send the setup link.`);
        nav(`${P.users}/${rec.id}`);
      }
    });
  };
  const title = ex ? 'Edit User' : 'Add User';
  return (
    <FormPage title={title} crumbs={crumbs(ex ? [{ label: ex.fullName, href: `${P.users}/${ex.id}` }, { label: 'Edit' }] : [{ label: title }])} backTo={ex ? `${P.users}/${ex.id}` : P.users} dirty={form.dirty} saving={saving} onSave={save}>
      <L.FormSection icon="person" title="Employee details">
        <Grid>
          <F form={form} name="fullName" label="Full name" required><L.TextInput placeholder="As on CNIC" /></F>
          <F form={form} name="email" label="Email address" required hint={ex ? undefined : 'The password setup link is sent here'}><L.TextInput type="email" placeholder="name@oceangate.pk" /></F>
          <F form={form} name="phone" label="Phone number" required><PkPhone placeholder="+92 300 1234567" /></F>
        </Grid>
        <Grid>
          <F form={form} name="designation" label="Official designation" required><L.TextInput placeholder="e.g. Booking Officer" /></F>
          <F form={form} name="cnic" label="CNIC (National ID)" required><CnicInput /></F>
          <F form={form} name="employeeId" label="Employee ID" required><L.TextInput placeholder="e.g. OG-042" /></F>
        </Grid>
        <Grid>
          <F form={form} name="joiningDate" label="Joining date" required><L.DatePicker placeholder="DD Mmm YYYY" /></F>
          <F form={form} name="premises" label="Assigned premises"><L.SelectInput options={OFFICES} placeholder="Select premises or office" /></F>
          <div className="ca-field">
            {self ? <L.Field label="Account status" hint="You can’t deactivate your own account"><L.RadioGroup direction="row" value="active" disabled options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} ariaLabel="Account status" /></L.Field>
              : <L.StatusField label="Account status" value={form.values.status} onChange={form.set('status')} />}
          </div>
        </Grid>
      </L.FormSection>
      <L.FormSection icon="key" title="Access">
        <Grid>
          {self ? <ReadOnlyF label="System role" value={role?.name || ''} hint="Your own role can’t be changed" />
            : <F form={form} name="roleId" label="System role" required hint="One role per user"><L.SelectInput options={db.roles.map((r) => ({ value: r.id, label: r.name }))} placeholder="Select role" /></F>}
          <Spacer /><Spacer />
        </Grid>
        {role ? <PermissionMatrix value={role.permissions} readOnly /> : null}
      </L.FormSection>
      <L.FormSection icon="attachment" title="Authorized signature">
        <Grid>
          <div className="ca-field">
            <L.Field label="Authorized signature file" hint="Optional · PNG or JPG">
              {form.values.signature
                ? <L.FileList files={[{ ...form.values.signature, status: 'done' }]} columns={1} onRemove={() => form.set('signature')(null)} />
                : <L.UploadField accept="image/*" onFile={(f: { name: string; size: number }) => form.set('signature')(f)} />}
            </L.Field>
          </div>
          <Spacer /><Spacer />
        </Grid>
      </L.FormSection>
    </FormPage>
  );
}

/* ================= User page ================= */
function UserPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const [linkOpen, setLinkOpen] = useState(false);
  const u = db.users.find((x) => x.id === id);
  if (!u) return <NotFound module={TITLE} href={P.users} />;
  const role = db.roles.find((r) => r.id === u.roleId);
  const self = isSelf(u);
  const link = u.setupToken ? `${location.origin}/setup-password/${u.setupToken}` : '';
  const actions = [
    self
      ? <L.Button key="tg" variant="danger-soft" icon="block" label="Deactivate" disabled disabledReason="You can’t deactivate your own account" />
      : u.status === 'inactive'
        ? <L.Button key="tg" variant="success-soft" icon="toggle_on" label="Activate" onClick={() => t.ask(u)} />
        : <L.Button key="tg" variant="danger-soft" icon="block" label="Deactivate" onClick={() => t.ask(u)} />,
    <L.Button key="ac" icon="history" label="Activity" onClick={() => nav(`${P.users}/${u.id}/activity`)} />,
    ...(u.status === 'pending' ? [<L.Button key="rs" icon="mail" label="Resend setup link" onClick={() => setLinkOpen(true)} />] : []),
    <L.Button key="ed" variant="primary" icon="edit" label="Edit" onClick={() => nav(`${P.users}/${u.id}/edit`)} />,
  ];
  return (
    <DetailPage
      title={u.fullName}
      crumbs={crumbs([{ label: u.fullName }])}
      status={<span className="ca-title-tags"><L.StatusBadge {...badge(u.status)} />{u.clientAdmin ? <L.Tag label="Client Admin" variant="gray" /> : null}</span>}
      actions={actions}
      tabs={[
        {
          id: 'details', label: 'User details',
          content: <DetailsGrid items={[
            { label: 'Full name', value: u.fullName },
            { label: 'Email address', value: u.email },
            { label: 'Phone number', value: fmtPhone(u.phone) },
            { label: 'Official designation', value: u.designation },
            { label: 'CNIC (National ID)', value: u.cnic },
            { label: 'Employee ID', value: u.employeeId },
            { label: 'Joining date', value: fmtDate(u.joiningDate) },
            { label: 'Assigned premises', value: u.premises },
            { label: 'System role', value: role ? <a className="ca-link" href={`${P.roles}/${role.id}`}>{role.name}</a> : '' },
            { label: 'Account status', value: <L.StatusBadge {...badge(u.status)} /> },
            { label: 'Password setup link', value: u.status === 'pending' && link
              ? <span className="ca-setup-link">Sent {fmtDateTime(u.setupSentAt)}<button type="button" className="ca-link" onClick={() => window.open(link, '_blank')}>Open as {u.fullName.split(' ')[0]} (demo)</button></span>
              : u.password ? 'Password set' : '' },
            { label: 'Authorized signature', value: u.signature?.name },
            ...auditItems(u),
          ]} />,
        },
        { id: 'permissions', label: 'Permissions', content: role ? <PermissionMatrix value={role.permissions} readOnly /> : <L.EmptyState icon="key" title="No role" description="Assign a role from Edit." /> },
      ]}
    >
      {t.el}
      <ConfirmDialog
        open={linkOpen}
        tone="default"
        title="Resend the password setup link?"
        description={`A new link goes to ${u.email}. The earlier link stops working.`}
        confirmLabel="Resend link"
        confirmIcon="send"
        onCancel={() => setLinkOpen(false)}
        onConfirm={() => { const tk = sendSetupLink(u, true); setLinkOpen(false); toast.success('Setup link sent', `${u.email} · demo link: /setup-password/${tk}`); }}
      />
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
  const u = db.users.find((x) => x.id === id);
  if (!u) return <NotFound module={TITLE} href={P.users} />;
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: u.fullName, href: `${P.users}/${u.id}` }, { label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD && a.recordId === u.id)} />;
}

export const userRoutes = [
  { path: P.users, element: <UserList /> },
  { path: `${P.users}/new`, element: <UserForm /> },
  { path: `${P.users}/activity`, element: <ModuleActivity /> },
  { path: `${P.users}/:id`, element: <UserPage /> },
  { path: `${P.users}/:id/edit`, element: <UserForm /> },
  { path: `${P.users}/:id/activity`, element: <RecordActivity /> },
];
