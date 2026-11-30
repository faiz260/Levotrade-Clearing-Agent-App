import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../ds';
import { useDb } from '../store/db';
import type { Perm, Role } from '../store/types';
import { P } from '../app/nav';
import { ASSIGNED_MODULES, PERMS } from '../store/constants';
import { ActivityPage, DetailPage, DetailsGrid, ExportButton, FormPage, HOME, ListPage, auditItems, useSaving } from '../engine/pages';
import { F, Grid, req, useForm } from '../engine/form';
import { ConfirmDialog } from '../engine/Confirm';
import { addActivity, meta, saveRecord } from '../engine/records';
import { fmtDate } from '../lib/format';
import { NotFound } from './common';

const TITLE = 'Roles';
const MOD = 'roles';
const crumbs = (extra: { label: string; href?: string }[] = []) => [HOME, { label: 'User Management' }, { label: TITLE, href: P.roles }, ...extra];
const PERM_LABEL: Record<Perm, string> = { view: 'View', add: 'Add', edit: 'Edit', list: 'List' };
const countModules = (r: Role) => Object.values(r.permissions).filter((p) => p && p.length).length;
export const permSummary = (p: Perm[] = []) => PERMS.filter((x) => p.includes(x)).map((x) => PERM_LABEL[x]).join(', ');

/* ================= Permission matrix ================= */
export function PermissionMatrix({ value, onChange, readOnly, invalid }: { value: Record<string, Perm[]>; onChange?: (v: Record<string, Perm[]>) => void; readOnly?: boolean; invalid?: boolean }) {
  const groups = Array.from(new Set(ASSIGNED_MODULES.map((m) => m.group)));
  const has = (m: string, p: Perm) => (value[m] || []).includes(p);
  const set = (m: string, p: Perm, on: boolean) => {
    const cur = new Set(value[m] || []);
    if (on) cur.add(p); else cur.delete(p);
    onChange?.({ ...value, [m]: PERMS.filter((x) => cur.has(x)) });
  };
  const setRow = (m: string, on: boolean) => onChange?.({ ...value, [m]: on ? [...PERMS] : [] });
  const colAll = (p: Perm) => ASSIGNED_MODULES.every((m) => has(m.id, p));
  const colSome = (p: Perm) => ASSIGNED_MODULES.some((m) => has(m.id, p));
  const setCol = (p: Perm, on: boolean) => {
    const next = { ...value };
    ASSIGNED_MODULES.forEach((m) => {
      const cur = new Set(next[m.id] || []);
      if (on) cur.add(p); else cur.delete(p);
      next[m.id] = PERMS.filter((x) => cur.has(x));
    });
    onChange?.(next);
  };
  return (
    <div className={'ca-perm-wrap' + (invalid ? ' is-invalid' : '')} id="f-permissions" tabIndex={-1}>
      <table className="ca-perm-table">
        <thead>
          <tr>
            <th>Module</th>
            {PERMS.map((p) => (
              <th key={p} className="is-c">
                {readOnly ? PERM_LABEL[p] : <L.Checkbox label={PERM_LABEL[p]} checked={colAll(p)} indeterminate={!colAll(p) && colSome(p)} onChange={(on: boolean) => setCol(p, on)} />}
              </th>
            ))}
            {readOnly ? null : <th className="is-c">All</th>}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <GroupRows key={g} group={g} readOnly={readOnly} has={has} set={set} setRow={setRow} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
function GroupRows({ group, readOnly, has, set, setRow }: { group: string; readOnly?: boolean; has: (m: string, p: Perm) => boolean; set: (m: string, p: Perm, on: boolean) => void; setRow: (m: string, on: boolean) => void }) {
  const mods = ASSIGNED_MODULES.filter((m) => m.group === group);
  return (
    <>
      <tr><td className="is-group" colSpan={readOnly ? 5 : 6}>{group}</td></tr>
      {mods.map((m) => {
        const all = PERMS.every((p) => has(m.id, p));
        const some = PERMS.some((p) => has(m.id, p));
        return (
          <tr key={m.id}>
            <td>{m.label}</td>
            {PERMS.map((p) => (
              <td key={p} className="is-c">
                {readOnly
                  ? (has(m.id, p) ? <span className="ca-perm-yes" aria-label="Granted"><L.Icon name="check_circle" size={20} /></span> : <span className="ca-perm-no" aria-label="Not granted">—</span>)
                  : <L.Checkbox ariaLabel={`${PERM_LABEL[p]} ${m.label}`} checked={has(m.id, p)} onChange={(on: boolean) => set(m.id, p, on)} />}
              </td>
            ))}
            {readOnly ? null : <td className="is-c"><L.Checkbox ariaLabel={`All permissions on ${m.label}`} checked={all} indeterminate={!all && some} onChange={(on: boolean) => setRow(m.id, on)} /></td>}
          </tr>
        );
      })}
    </>
  );
}

/* ================= List ================= */
function RoleList() {
  const db = useDb();
  const nav = useNavigate();
  const rows = db.roles.map((r) => ({ id: r.id, name: r.name, description: r.description, modules: countModules(r), users: db.users.filter((u) => u.roleId === r.id).length, updated: fmtDate(r.updatedAt), system: !!r.system, rec: r }));
  type Row = (typeof rows)[number];
  return (
    <ListPage
      title={TITLE}
      crumbs={crumbs()}
      info="A role is a set of permissions (View, Add, Edit, List) on the modules LevoAdmin assigned to this Clearance Agent."
      loadingKey="roles"
      activityHref={`${P.roles}/activity`}
      actions={[
        <ExportButton key="ex" fileName="roles" headers={['Role name', 'Description', 'Modules', 'Users']} rows={() => rows.map((r) => [r.name, r.description, r.modules, r.users])} />,
        <L.Button key="add" variant="primary" icon="add" label="Add Role" onClick={() => nav(`${P.roles}/new`)} />,
      ]}
      table={{
        rows,
        tabs: [{ id: 'all', label: 'All', count: rows.length }],
        searchPlaceholder: 'Search role name',
        columns: [
          { id: 'name', label: 'Role name', type: 'link', priority: 'high', sticky: 'start', minWidth: 200, locked: true, href: (r: Row) => `${P.roles}/${r.id}` },
          { id: 'description', label: 'Description', priority: 'medium', minWidth: 280 },
          { id: 'modules', label: 'Modules with access', type: 'number', align: 'right', priority: 'medium' },
          { id: 'users', label: 'Users', type: 'number', align: 'right', priority: 'high' },
          { id: 'updated', label: 'Last updated', priority: 'low' },
          {
            id: 'actions', label: '', sticky: 'end', width: 64, locked: true,
            render: (r: Row) => (
              <L.RowActionsButton
                actions={[{ id: 'view', label: 'View', icon: 'visibility' }, { id: 'edit', label: 'Edit', icon: 'edit', disabled: r.system, description: r.system ? 'Set up by LevoAdmin' : undefined }]}
                onAction={(a: string) => (a === 'view' ? nav(`${P.roles}/${r.id}`) : nav(`${P.roles}/${r.id}/edit`))}
              />
            ),
          },
        ],
      }}
      empty={{ icon: 'key', title: 'No roles yet', description: 'Create a role, then assign it to users.', actionLabel: 'Add Role', onAction: () => nav(`${P.roles}/new`) }}
    />
  );
}

/* ================= Add / Edit ================= */
type RForm = { name: string; description: string; permissions: Record<string, Perm[]> };
function RoleForm() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const ex = id ? db.roles.find((r) => r.id === id) : undefined;
  const { saving, run } = useSaving();
  const [confirm, setConfirm] = useState(false);
  const form = useForm<RForm>(
    ex ? { name: ex.name, description: ex.description, permissions: ex.permissions } : { name: '', description: '', permissions: {} },
    (v) => ({
      name: req(v.name, 'Enter the role name'),
      permissions: Object.values(v.permissions).some((p) => p && p.length) ? undefined : 'Grant at least one permission',
    }),
  );
  if (id && !ex) return <NotFound module={TITLE} href={P.roles} />;
  if (ex?.system) return <NotFound module={TITLE} href={P.roles} />;
  const usersWithRole = ex ? db.users.filter((u) => u.roleId === ex.id) : [];
  const commit = () => {
    const v = form.values;
    run(() => {
      const permissions = Object.fromEntries(Object.entries(v.permissions).filter(([, p]) => p && p.length));
      if (ex) {
        const rec: Role = { ...ex, name: v.name.trim(), description: v.description.trim(), permissions, ...meta.touch() };
        saveRecord('roles', rec, false);
        const changes = ASSIGNED_MODULES.filter((m) => permSummary(ex.permissions[m.id]) !== permSummary(permissions[m.id]))
          .map((m) => ({ field: m.label, from: permSummary(ex.permissions[m.id]) || undefined, to: permSummary(permissions[m.id]) || 'No access' }));
        if (ex.name !== rec.name) changes.unshift({ field: 'Role name', from: ex.name, to: rec.name });
        if (changes.length) addActivity({ module: MOD, recordId: rec.id, action: 'updated', text: `updated role ${rec.name}`, changes });
        toast.success('Role saved', usersWithRole.length ? `${usersWithRole.length} user${usersWithRole.length > 1 ? 's' : ''} now have the new permissions.` : rec.name);
        nav(`${P.roles}/${rec.id}`);
      } else {
        const rec: Role = { ...meta.create(), name: v.name.trim(), description: v.description.trim(), permissions };
        saveRecord('roles', rec, true);
        addActivity({ module: MOD, recordId: rec.id, action: 'created', text: `created role ${rec.name}` });
        toast.success('Role added', `${rec.name} can now be assigned to users.`);
        nav(`${P.roles}/${rec.id}`);
      }
    });
  };
  const save = () => {
    if (!form.validate()) return;
    const dupe = db.roles.find((r) => r.name.trim().toLowerCase() === form.values.name.trim().toLowerCase() && r.id !== ex?.id);
    if (dupe) { form.fail('name', `A role named ${dupe.name} already exists`); return; }
    if (ex && usersWithRole.length) { setConfirm(true); return; }
    commit();
  };
  const title = ex ? 'Edit Role' : 'Add Role';
  const granted = ASSIGNED_MODULES.filter((m) => (form.values.permissions[m.id] || []).length).length;
  return (
    <FormPage title={title} crumbs={crumbs(ex ? [{ label: ex.name, href: `${P.roles}/${ex.id}` }, { label: 'Edit' }] : [{ label: title }])} backTo={ex ? `${P.roles}/${ex.id}` : P.roles} dirty={form.dirty} saving={saving} onSave={save}>
      <L.FormSection icon="assignment" title="Role details">
        <Grid>
          <F form={form} name="name" label="Role name" required><L.TextInput placeholder="e.g. Booking Officer" /></F>
          <F form={form} name="description" label="Description" span={2}><L.TextInput placeholder="What this role is for" /></F>
        </Grid>
      </L.FormSection>
      <L.FormSection icon="key" title="Permissions" count={granted}>
        <div className="ca-perm-toolbar">
          <p>Only modules LevoAdmin assigned to this workspace are listed. Grant View, Add, Edit and List separately.</p>
        </div>
        <div>
          <PermissionMatrix value={form.values.permissions} onChange={form.set('permissions')} invalid={!!form.errors.permissions} />
          {form.errors.permissions ? <p className="ca-perm-msg"><L.Icon name="error" size={16} />{form.errors.permissions}</p> : null}
        </div>
      </L.FormSection>
      <ConfirmDialog
        open={confirm}
        tone="default"
        title={`Change permissions for ${usersWithRole.length} user${usersWithRole.length > 1 ? 's' : ''}?`}
        description={`${usersWithRole.map((u) => u.fullName).join(', ')} use ${ex?.name}. They get the new permissions as soon as you save.`}
        confirmLabel="Save changes"
        confirmIcon="save"
        onCancel={() => setConfirm(false)}
        onConfirm={() => { setConfirm(false); commit(); }}
      />
    </FormPage>
  );
}

/* ================= Role page ================= */
function RolePage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const r = db.roles.find((x) => x.id === id);
  if (!r) return <NotFound module={TITLE} href={P.roles} />;
  const users = db.users.filter((u) => u.roleId === r.id);
  const urows = users.map((u) => ({ id: u.id, status: u.status, name: u.fullName, email: u.email, designation: u.designation }));
  type U = (typeof urows)[number];
  return (
    <DetailPage
      title={r.name}
      crumbs={crumbs([{ label: r.name }])}
      status={r.system ? <L.Tag label="Set up by LevoAdmin" variant="gray" /> : undefined}
      actions={[
        <L.Button key="ac" icon="history" label="Activity" onClick={() => nav(`${P.roles}/${r.id}/activity`)} />,
        r.system
          ? <L.Button key="ed" variant="primary" icon="edit" label="Edit" disabled disabledReason="The Client Admin role is managed by LevoAdmin" />
          : <L.Button key="ed" variant="primary" icon="edit" label="Edit" onClick={() => nav(`${P.roles}/${r.id}/edit`)} />,
      ]}
      tabs={[
        {
          id: 'details', label: 'Role details',
          content: <DetailsGrid items={[
            { label: 'Role name', value: r.name },
            { label: 'Description', value: r.description, span: 2 },
            { label: 'Modules with access', value: `${countModules(r)} of ${ASSIGNED_MODULES.length}` },
            { label: 'Users', value: String(users.length) },
            { label: 'Type', value: r.system ? 'System role' : 'Custom role' },
            ...auditItems(r),
          ]} />,
        },
        { id: 'permissions', label: 'Permissions', count: countModules(r), content: <PermissionMatrix value={r.permissions} readOnly /> },
        {
          id: 'users', label: 'Users', count: users.length,
          content: (
            <L.DataTableCard selectable={false} pageSize={10} rows={urows} searchPlaceholder="Search users"
              tabs={[{ id: 'all', label: 'All', count: urows.length }]}
              columns={[
                { id: 'name', label: 'Full name', type: 'link', priority: 'high', href: (u: U) => `${P.users}/${u.id}` },
                { id: 'email', label: 'Email address', priority: 'high' },
                { id: 'designation', label: 'Official designation', priority: 'medium' },
                { id: 'status', label: 'Account status', render: (u: U) => <L.StatusBadge status={u.status} label={u.status === 'pending' ? 'Pending setup' : undefined} /> },
              ]}
              empty={<L.EmptyState icon="group" title="No users with this role" description="Assign this role when you add or edit a user." action={{ label: 'Add User', icon: 'person_add', onClick: () => nav(`${P.users}/new`) }} />}
            />
          ),
        },
      ]}
    />
  );
}

function ModuleActivity() {
  const db = useDb();
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD)} />;
}
function RecordActivity() {
  const { id } = useParams();
  const db = useDb();
  const r = db.roles.find((x) => x.id === id);
  if (!r) return <NotFound module={TITLE} href={P.roles} />;
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: r.name, href: `${P.roles}/${r.id}` }, { label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD && a.recordId === r.id)} />;
}

export const roleRoutes = [
  { path: P.roles, element: <RoleList /> },
  { path: `${P.roles}/new`, element: <RoleForm /> },
  { path: `${P.roles}/activity`, element: <ModuleActivity /> },
  { path: `${P.roles}/:id`, element: <RolePage /> },
  { path: `${P.roles}/:id/edit`, element: <RoleForm /> },
  { path: `${P.roles}/:id/activity`, element: <RecordActivity /> },
];
