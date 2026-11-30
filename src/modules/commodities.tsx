import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../ds';
import { useDb, diff } from '../store/db';
import type { Commodity } from '../store/types';
import { P } from '../app/nav';
import { COMMODITY_CATEGORIES } from '../store/constants';
import { ActivityPage, DetailPage, DetailsGrid, ExportButton, FormPage, HOME, ListPage, STATUS_TABS, auditItems, recordActions, statusCell, useSaving, type RowAction } from '../engine/pages';
import { F, Grid, Spacer, StatusF, req, useForm } from '../engine/form';
import { StatusConfirm } from '../engine/Confirm';
import { addActivity, meta, saveRecord, statusLabel, toggleStatus } from '../engine/records';
import { NotFound } from './common';

const TITLE = 'Commodities';
const MOD = 'commodity';
const crumbs = (extra: { label: string; href?: string }[] = []) => [HOME, { label: TITLE, href: P.commodities }, ...extra];
const HS = /^\d{4}\.\d{2}\.\d{2}$/;
export const maskHs = (v: string) => {
  const d = (v || '').replace(/\D/g, '').slice(0, 8);
  return d.length <= 4 ? d : d.length <= 6 ? d.slice(0, 4) + '.' + d.slice(4) : d.slice(0, 4) + '.' + d.slice(4, 6) + '.' + d.slice(6);
};
const hazardTag = (h: string) => (h === 'yes' ? <L.Tag label="Hazardous" kind="carrier" /> : <L.Tag label="No" variant="gray" />);

function useToggle() {
  const [rec, setRec] = useState<Commodity | null>(null);
  const el = (
    <StatusConfirm
      open={!!rec}
      activate={rec?.status === 'inactive'}
      name={rec?.name || ''}
      consequence={`${rec?.name} will no longer be offered when selecting commodities on orders for My Shipper (NLC). Orders that already use it keep it.`}
      onCancel={() => setRec(null)}
      onConfirm={() => {
        const to = toggleStatus('commodities', rec!.id, MOD, rec!.id, rec!.name);
        toast.success(to === 'active' ? 'Commodity activated' : 'Commodity deactivated', rec!.name);
        setRec(null);
      }}
    />
  );
  return { ask: setRec, el };
}

function CommodityList() {
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const rows = db.commodities.map((c) => ({ id: c.id, status: c.status, name: c.name, category: c.category, scientific: c.scientificName, hs: c.hsCode, hsDesc: c.hsDescription, hazardous: c.hazardous, rec: c }));
  type Row = (typeof rows)[number];
  const actions = (r: Row): RowAction[] => [
    { id: 'view', label: 'View', icon: 'visibility' }, { id: 'edit', label: 'Edit', icon: 'edit' }, { id: 'sep', label: '', separator: true },
    r.status === 'active' ? { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true } : { id: 'toggle', label: 'Activate', icon: 'toggle_on' },
  ];
  const onAction = (r: Row, a: string) => (a === 'view' ? nav(`${P.commodities}/${r.id}`) : a === 'edit' ? nav(`${P.commodities}/${r.id}/edit`) : t.ask(r.rec));
  return (
    <>
      <ListPage
        title={TITLE}
        loadingKey="commodities"
        activityHref={`${P.commodities}/activity`}
        actions={[
          <ExportButton key="ex" fileName="commodities" headers={['Commodity name', 'Category', 'Scientific name', 'HS code', 'HS code description', 'Hazardous', 'Status']}
            rows={() => rows.map((r) => [r.name, r.category, r.scientific, r.hs, r.hsDesc, r.hazardous === 'yes' ? 'Yes' : 'No', statusLabel(r.status)])} />,
          <L.Button key="add" variant="primary" icon="add" label="Add Commodity" onClick={() => nav(`${P.commodities}/new`)} />,
        ]}
        table={{
          rows,
          tabs: STATUS_TABS(rows),
          searchPlaceholder: 'Search name, HS code or description',
          filters: [
            { id: 'category', label: 'Category', options: COMMODITY_CATEGORIES.map((c) => ({ value: c, label: c })) },
            { id: 'hazardous', label: 'Hazardous', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
          ],
          columns: [
            { id: 'name', label: 'Commodity name', type: 'link', priority: 'high', sticky: 'start', minWidth: 220, locked: true, href: (r: Row) => `${P.commodities}/${r.id}` },
            { id: 'category', label: 'Category', priority: 'high', render: (r: Row) => <L.Tag label={r.category} variant="outline" color="teal" /> },
            { id: 'hs', label: 'HS code', priority: 'high' },
            { id: 'hsDesc', label: 'HS code description', priority: 'low', minWidth: 220 },
            { id: 'scientific', label: 'Scientific name', priority: 'low' },
            { id: 'hazardous', label: 'Hazardous', priority: 'medium', render: (r: Row) => hazardTag(r.hazardous) },
            { id: 'status', label: 'Status', priority: 'high', sticky: 'end', width: 160, locked: true, render: statusCell<Row>((r) => ({ status: r.status }), actions, onAction) },
          ],
        }}
        empty={{ icon: 'package_2', title: 'No commodities yet', description: 'Add the goods you clear, with their category and HS code.', actionLabel: 'Add Commodity', onAction: () => nav(`${P.commodities}/new`) }}
      />
      {t.el}
    </>
  );
}

type CForm = { name: string; category: string; scientificName: string; hsCode: string; hsDescription: string; hazardous: string; remarks: string; status: string };
const LABELS = { name: 'Commodity name', category: 'Category', scientificName: 'Scientific name', hsCode: 'HS code', hsDescription: 'HS code description', hazardous: 'Hazardous material', remarks: 'Remarks', status: 'Status' };

function CommodityForm() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const ex = id ? db.commodities.find((c) => c.id === id) : undefined;
  const { saving, run } = useSaving();
  const form = useForm<CForm>(
    ex ? { name: ex.name, category: ex.category, scientificName: ex.scientificName, hsCode: ex.hsCode, hsDescription: ex.hsDescription, hazardous: ex.hazardous, remarks: ex.remarks, status: ex.status }
      : { name: '', category: '', scientificName: '', hsCode: '', hsDescription: '', hazardous: 'no', remarks: '', status: 'active' },
    (v) => ({
      name: req(v.name, 'Enter the commodity name'),
      category: req(v.category, 'Select a category'),
      hsCode: v.hsCode && !HS.test(v.hsCode) ? 'Enter the HS code as 0000.00.00, for example 0306.17.00' : undefined,
    }),
  );
  if (id && !ex) return <NotFound module={TITLE} href={P.commodities} />;
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    run(() => {
      const data = { name: v.name.trim(), category: v.category, scientificName: v.scientificName.trim(), hsCode: v.hsCode, hsDescription: v.hsDescription.trim(), hazardous: v.hazardous as 'yes' | 'no', remarks: v.remarks.trim(), status: v.status as 'active' | 'inactive' };
      if (ex) {
        const rec = { ...ex, ...data, ...meta.touch() };
        saveRecord('commodities', rec, false);
        const changes = diff(ex as unknown as Record<string, unknown>, rec as unknown as Record<string, unknown>, LABELS, (k, x) => (k === 'status' ? statusLabel(String(x)) : k === 'hazardous' ? (x === 'yes' ? 'Yes' : 'No') : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: rec.id, action: 'updated', text: `updated ${rec.name}`, changes });
        toast.success('Changes saved', rec.name);
        nav(`${P.commodities}/${rec.id}`);
      } else {
        const rec: Commodity = { ...meta.create(), ...data };
        saveRecord('commodities', rec, true);
        addActivity({ module: MOD, recordId: rec.id, action: 'created', text: `added commodity ${rec.name}` });
        toast.success('Commodity added', rec.name);
        nav(`${P.commodities}/${rec.id}`);
      }
    });
  };
  const title = ex ? 'Edit Commodity' : 'Add Commodity';
  return (
    <FormPage title={title} crumbs={crumbs(ex ? [{ label: ex.name, href: `${P.commodities}/${ex.id}` }, { label: 'Edit' }] : [{ label: title }])} backTo={ex ? `${P.commodities}/${ex.id}` : P.commodities} dirty={form.dirty} saving={saving} onSave={save}>
      <L.FormSection icon="inventory" title="Commodity details">
        <Grid>
          <F form={form} name="name" label="Commodity name" required hint="Doesn’t have to be unique"><L.TextInput placeholder="e.g. Frozen Vannamei Shrimp" /></F>
          <F form={form} name="category" label="Category" required><L.SelectInput placeholder="Select category" options={COMMODITY_CATEGORIES} /></F>
          <F form={form} name="scientificName" label="Scientific name"><L.TextInput placeholder="e.g. Litopenaeus vannamei" /></F>
        </Grid>
        <Grid>
          <F form={form} name="hsCode" label="HS code" hint="Format 0000.00.00"><HsInput /></F>
          <F form={form} name="hsDescription" label="HS code description" span={2}><L.TextInput placeholder="Tariff description" /></F>
        </Grid>
        <Grid>
          <div className="ca-field"><L.Field label="Hazardous material" required><L.RadioGroup direction="row" value={form.values.hazardous} onChange={form.set('hazardous')} options={[{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }]} ariaLabel="Hazardous material" /></L.Field></div>
          <StatusF form={form} />
          <Spacer />
        </Grid>
        <Grid>
          <F form={form} name="remarks" label="Remarks" span={2}><L.TextArea placeholder="Free notes" rows={3} /></F>
          <Spacer />
        </Grid>
      </L.FormSection>
    </FormPage>
  );
}

export function HsInput(props: { value?: string; onChange?: (v: string) => void; id?: string; invalid?: boolean; describedBy?: string }) {
  return <L.TextInput {...props} inputMode="numeric" placeholder="0000.00.00" onChange={(v: string) => props.onChange?.(maskHs(v))} />;
}

function CommodityPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const c = db.commodities.find((x) => x.id === id);
  if (!c) return <NotFound module={TITLE} href={P.commodities} />;
  return (
    <DetailPage
      title={c.name}
      crumbs={crumbs([{ label: c.name }])}
      status={{ status: c.status }}
      actions={recordActions({ active: c.status === 'active', onToggle: () => t.ask(c), onActivity: () => nav(`${P.commodities}/${c.id}/activity`), onEdit: () => nav(`${P.commodities}/${c.id}/edit`) })}
      tabs={[{
        id: 'details', label: 'Commodity details',
        content: <DetailsGrid items={[
          { label: 'Commodity name', value: c.name },
          { label: 'Category', value: <L.Tag label={c.category} variant="outline" color="teal" /> },
          { label: 'Scientific name', value: c.scientificName ? <i>{c.scientificName}</i> : '' },
          { label: 'HS code', value: c.hsCode },
          { label: 'HS code description', value: c.hsDescription, span: 2 },
          { label: 'Hazardous material', value: hazardTag(c.hazardous) },
          { label: 'Status', value: <L.StatusBadge status={c.status} /> },
          { label: 'Remarks', value: c.remarks },
          ...auditItems(c),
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
  const c = db.commodities.find((x) => x.id === id);
  if (!c) return <NotFound module={TITLE} href={P.commodities} />;
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: c.name, href: `${P.commodities}/${c.id}` }, { label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD && a.recordId === c.id)} />;
}

export const commodityRoutes = [
  { path: P.commodities, element: <CommodityList /> },
  { path: `${P.commodities}/new`, element: <CommodityForm /> },
  { path: `${P.commodities}/activity`, element: <ModuleActivity /> },
  { path: `${P.commodities}/:id`, element: <CommodityPage /> },
  { path: `${P.commodities}/:id/edit`, element: <CommodityForm /> },
  { path: `${P.commodities}/:id/activity`, element: <RecordActivity /> },
];
