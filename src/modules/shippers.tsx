import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { L, toast } from '../ds';
import { useDb, diff, mutate } from '../store/db';
import type { Premises, Shipper, StoredFile } from '../store/types';
import { P } from '../app/nav';
import { PK_CITIES } from '../store/constants';
import { ActivityPage, DetailPage, DetailsGrid, ExportButton, FormPage, HOME, ListPage, ModalForm, STATUS_TABS, auditItems, recordActions, statusCell, useSaving, type RowAction } from '../engine/pages';
import { F, Grid, ReadOnlyF, Spacer, StatusF, cnicErr, emailErr, fmtPhone, normPhone, phoneErr, req, useForm , PkPhone } from '../engine/form';
import { StatusConfirm } from '../engine/Confirm';
import { addActivity, meta, saveRecord, statusLabel, toggleStatus } from '../engine/records';
import { CnicInput } from './carriers';
import { CodeText } from './yards';
import { NotFound } from './common';

const TITLE = 'Shippers';
const MOD = 'shippers';
const crumbs = (extra: { label: string; href?: string }[] = []) => [HOME, { label: TITLE, href: P.shippers }, ...extra];
const COUNTRIES = ['Pakistan', 'United Arab Emirates', 'China', 'United Kingdom', 'United States'];
const FLAG: Record<string, string> = { Pakistan: 'pk', 'United Arab Emirates': 'ae', China: 'cn', 'United Kingdom': 'gb', 'United States': 'us' };
const nlcTag = <L.Tag key="nlc" kind="nlc" label="NLC" />;

function useToggle() {
  const [rec, setRec] = useState<Shipper | null>(null);
  const el = (
    <StatusConfirm
      open={!!rec}
      activate={rec?.status === 'inactive'}
      name={rec?.name || ''}
      consequence={`${rec?.name} won’t appear when Shipper Type is My Shipper in orders and settlements. Its orders, invoices and balances stay in the system.`}
      onCancel={() => setRec(null)}
      onConfirm={() => {
        const to = toggleStatus('shippers', rec!.id, MOD, rec!.id, rec!.name);
        toast.success(to === 'active' ? 'Shipper activated' : 'Shipper deactivated', rec!.name);
        setRec(null);
      }}
    />
  );
  return { ask: setRec, el };
}

/* ================= List ================= */
function ShipperList() {
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const rows = [
    ...db.shippers.map((s) => ({
      id: s.id, kind: 'NLC' as const, status: s.status, name: s.name, shipperId: s.shipperId, code: s.code, city: s.city, ntn: s.ntn, focal: s.focalPerson,
      mobile: fmtPhone(s.focalMobile), email: s.email, premises: db.premises.filter((p) => p.shipperId === s.id).length as number | null, rec: s as Shipper | null,
    })),
    // Associated Shippers: Levotrade Shippers (LC) linked to this agent through Associate Agent.
    ...db.lcShippers.map((s) => ({
      id: s.id, kind: 'LC' as const, status: 'active', name: s.name, shipperId: s.code, code: s.code, city: s.city, ntn: s.ntn, focal: db.lcProfiles?.[s.id]?.signatory || '',
      mobile: '', email: s.email, premises: null as number | null, rec: null as Shipper | null,
    })),
  ];
  const own = rows.filter((r) => r.kind === 'NLC');
  const assoc = rows.filter((r) => r.kind === 'LC');
  type Row = (typeof rows)[number];
  const actions = (r: Row): RowAction[] => r.kind === 'LC' ? [
    { id: 'orders', label: 'View Orders', icon: 'inventory_2' }, { id: 'ledger', label: 'Shipper Ledger', icon: 'account_balance' },
  ] : [
    { id: 'view', label: 'View', icon: 'visibility' }, { id: 'edit', label: 'Edit', icon: 'edit' }, { id: 'premises', label: 'Premises', icon: 'location_on' }, { id: 'sep', label: '', separator: true },
    r.status === 'active' ? { id: 'toggle', label: 'Deactivate', icon: 'block', danger: true } : { id: 'toggle', label: 'Activate', icon: 'toggle_on' },
  ];
  const onAction = (r: Row, a: string) => (a === 'orders' ? nav(`/orders/shipper/lc-${r.id}`) : a === 'ledger' ? nav(`/settlement-management/shipper-ledger/lc-${r.id}`) : a === 'view' ? nav(`${P.shippers}/${r.id}`) : a === 'edit' ? nav(`${P.shippers}/${r.id}/edit`) : a === 'premises' ? nav(`${P.shippers}/${r.id}?tab=premises`) : t.ask(r.rec!));
  const cities = Array.from(new Set(db.shippers.map((s) => s.city).filter(Boolean))).sort();
  return (
    <>
      <ListPage
        title={TITLE}
        info="My Shipper (NLC) profiles kept by this Clearance Agent. Levotrade Shippers (LC) come from exporters through Associate Agent."
        loadingKey="shippers"
        activityHref={`${P.shippers}/activity`}
        actions={[
          <ExportButton key="ex" fileName="shippers" headers={['Shipper ID', 'Code', 'Shipper name', 'NTN', 'City', 'Focal person', 'Mobile', 'Email', 'Premises', 'Status']}
            rows={() => own.map((r) => [r.shipperId, r.code, r.name, r.ntn, r.city, r.focal, r.mobile, r.email, r.premises ?? 0, statusLabel(r.status)])} />,
          <L.Button key="add" variant="primary" icon="add" label="Add Shipper" onClick={() => nav(`${P.shippers}/new`)} />,
        ]}
        table={{
          rows,
          tabs: [
            { id: 'all', label: 'All', count: own.length, filter: (r: Row) => r.kind === 'NLC' },
            { id: 'active', label: 'Active', count: own.filter((r) => r.status === 'active').length, filter: (r: Row) => r.kind === 'NLC' && r.status === 'active' },
            { id: 'inactive', label: 'Inactive', count: own.filter((r) => r.status === 'inactive').length, filter: (r: Row) => r.kind === 'NLC' && r.status === 'inactive' },
            { id: 'associated', label: 'Associated Shippers', count: assoc.length, filter: (r: Row) => r.kind === 'LC' },
          ],
          searchPlaceholder: 'Search shipper, code, ID or NTN',
          filters: [{ id: 'city', label: 'City', options: cities.map((c) => ({ value: c, label: c })) }],
          columns: [
            {
              id: 'name', label: 'Shipper Name', priority: 'high', sticky: 'start', minWidth: 230, locked: true,
              render: (r: Row) => <a className="lt-link type-table-cell" href={r.kind === 'LC' ? `/orders/shipper/lc-${r.id}` : `${P.shippers}/${r.id}`}>{r.name}</a>,
            },
            {
              id: 'shipperId', label: 'Shipper ID', priority: 'high',
              render: (r: Row) => (r.kind === 'LC' ? <span className="ca-initials" title={`${r.name} (LC)`}>{r.code}</span> : <span className="type-table-cell">{r.shipperId}</span>),
            },
            { id: 'code', label: 'Code', priority: 'medium', render: (r: Row) => <L.Tag label={r.code} variant="gray" /> },
            { id: 'ntn', label: 'NTN', priority: 'medium' },
            { id: 'city', label: 'City', priority: 'medium' },
            { id: 'focal', label: 'Focal Person', priority: 'low' },
            { id: 'premises', label: 'Premises', align: 'right', priority: 'low', render: (r: Row) => (r.premises === null ? <span className="ca-muted">—</span> : <span className="type-table-cell">{r.premises}</span>) },
            { id: 'status', label: 'Status', priority: 'high', sticky: 'end', width: 160, locked: true, render: statusCell<Row>((r) => ({ status: r.status }), actions, onAction) },
          ],
        }}
        empty={{ icon: 'groups', title: 'No shippers yet', description: 'Add the shippers you serve without a Levotrade workspace (My Shipper).', actionLabel: 'Add Shipper', onAction: () => nav(`${P.shippers}/new`) }}
      />
      {t.el}
    </>
  );
}

/* ================= Uploads ================= */
type Upload = StoredFile & { status?: 'uploading' | 'done' | 'error'; progress?: number; error?: string };
function UploadSlot({ title, caption, accept, value, onChange }: { title: string; caption: string; accept: string; value?: Upload | null; onChange: (f: Upload | null) => void }) {
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  const take = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { onChange({ name: f.name, size: f.size, status: 'error', error: 'File is larger than 2 MB' }); return; }
    const reader = new FileReader();
    let dataUrl: string | undefined;
    reader.onload = () => { dataUrl = f.size <= 400 * 1024 ? String(reader.result) : undefined; };
    if (f.type.startsWith('image/')) reader.readAsDataURL(f);
    let p = 0;
    onChange({ name: f.name, size: f.size, status: 'uploading', progress: 0 });
    timer.current = window.setInterval(() => {
      p += 20;
      if (p >= 100) {
        if (timer.current) clearInterval(timer.current);
        onChange({ name: f.name, size: f.size, status: 'done', progress: 100, dataUrl });
      } else onChange({ name: f.name, size: f.size, status: 'uploading', progress: p });
    }, 180);
  };
  return (
    <div className="ca-field">
      <L.Field label={title} hint={value ? undefined : undefined}>
        {value ? (
          <L.FileList files={[value]} columns={1} onRemove={() => onChange(null)} onRetry={() => onChange(null)} />
        ) : (
          <L.FileDropzone title={`Upload ${title.toLowerCase()}`} caption={caption} accept={accept} onFiles={take} buttonLabel="Browse" />
        )}
      </L.Field>
    </div>
  );
}

/* ================= Add / Edit ================= */
type SForm = {
  code: string; name: string; businessType: string; ntn: string; strn: string; status: string;
  country: string; city: string; address: string; landline: string; email: string;
  focalPerson: string; focalMobile: string; signatoryName: string; signatoryCnic: string;
  logo: Upload | null; letterhead: Upload | null; signature: Upload | null;
};
const LABELS = {
  name: 'Shipper Name', businessType: 'Business Type', ntn: 'Tax / NTN Number', strn: 'STRN', status: 'Status', country: 'Country', city: 'City', address: 'Complete Address',
  landline: 'Landline Number', email: 'Email Address', focalPerson: 'Focal Person Name', focalMobile: 'Focal Person Mobile', signatoryName: 'Authorized Signatory Name', signatoryCnic: 'Signatory CNIC / ID',
};

function ShipperForm() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const ex = id ? db.shippers.find((c) => c.id === id) : undefined;
  const { saving, run } = useSaving();
  const done = (f?: StoredFile | null): Upload | null => (f ? { ...f, status: 'done', progress: 100 } : null);
  const form = useForm<SForm>(
    ex ? {
      code: ex.code, name: ex.name, businessType: ex.businessType, ntn: ex.ntn, strn: ex.strn, status: ex.status, country: ex.country, city: ex.city, address: ex.address,
      landline: fmtPhone(ex.landline), email: ex.email, focalPerson: ex.focalPerson, focalMobile: fmtPhone(ex.focalMobile), signatoryName: ex.signatoryName, signatoryCnic: ex.signatoryCnic,
      logo: done(ex.logo), letterhead: done(ex.letterhead), signature: done(ex.signature),
    } : {
      code: '', name: '', businessType: 'Exporter', ntn: '', strn: '', status: 'active', country: 'Pakistan', city: '', address: '', landline: '', email: '',
      focalPerson: '', focalMobile: '', signatoryName: '', signatoryCnic: '', logo: null, letterhead: null, signature: null,
    },
    (v) => ({
      code: ex ? undefined : req(v.code, 'Enter a three-letter code') || (!/^[A-Z]{3}$/.test(v.code) ? 'Use exactly three letters, for example ABC' : undefined),
      name: req(v.name, 'Enter the shipper name'),
      businessType: req(v.businessType, 'Select the business type'),
      ntn: req(v.ntn, 'Enter the NTN') || (v.ntn.length !== 10 ? `NTN must be exactly 10 characters (you entered ${v.ntn.length})` : undefined),
      landline: phoneErr(v.landline, 'landline number'),
      email: emailErr(v.email),
      focalMobile: phoneErr(v.focalMobile, 'mobile number'),
      signatoryCnic: cnicErr(v.signatoryCnic),
    }),
  );
  if (id && !ex) return <NotFound module={TITLE} href={P.shippers} />;
  const uploading = [form.values.logo, form.values.letterhead, form.values.signature].some((u) => u?.status === 'uploading');
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    if (uploading) { toast.info('Upload in progress', 'Wait for the files to finish uploading.'); return; }
    if (!ex) {
      const taken = db.shippers.find((s) => s.code === v.code) || db.lcShippers.find((s) => s.code === v.code);
      if (taken) { form.fail('code', `Code ${v.code} is already used by ${taken.name}. Codes are unique across Levotrade.`); return; }
    }
    const keep = (u: Upload | null): StoredFile | null => (u && u.status === 'done' ? { name: u.name, size: u.size, dataUrl: u.dataUrl } : null);
    run(() => {
      const data = {
        name: v.name.trim(), businessType: v.businessType, ntn: v.ntn.trim(), strn: v.strn.trim(), status: v.status as 'active' | 'inactive', country: v.country, city: v.city,
        address: v.address.trim(), landline: normPhone(v.landline), email: v.email.trim(), focalPerson: v.focalPerson.trim(), focalMobile: normPhone(v.focalMobile),
        signatoryName: v.signatoryName.trim(), signatoryCnic: v.signatoryCnic.trim(), logo: keep(v.logo), letterhead: keep(v.letterhead), signature: keep(v.signature),
      };
      if (ex) {
        const rec = { ...ex, ...data, ...meta.touch() };
        saveRecord('shippers', rec, false);
        const changes = diff(ex as unknown as Record<string, unknown>, rec as unknown as Record<string, unknown>, { ...LABELS, logo: 'Company logo', letterhead: 'Letterhead', signature: 'Signature' },
          (k, x) => (k === 'status' ? statusLabel(String(x)) : ['landline', 'focalMobile'].includes(k) ? fmtPhone(String(x || '')) : ['logo', 'letterhead', 'signature'].includes(k) ? ((x as StoredFile | null)?.name || '') : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: rec.id, action: 'updated', text: `updated ${rec.name}`, changes });
        toast.success('Changes saved', rec.name);
        nav(`${P.shippers}/${rec.id}`);
      } else {
        const seq = db.counters.shipperSeq + 1;
        const rec: Shipper = { ...meta.create(), ...data, code: v.code, shipperId: `LVCA-${v.code}-${String(seq).padStart(6, '0')}` };
        saveRecord('shippers', rec, true);
        mutate((d) => { d.counters = { ...d.counters, shipperSeq: seq }; });
        addActivity({ module: MOD, recordId: rec.id, action: 'created', text: `added shipper ${rec.name}` });
        toast.success('Shipper added', `Shipper ID ${rec.shipperId}. Add its premises next.`);
        nav(`${P.shippers}/${rec.id}?tab=premises`);
      }
    });
  };
  const title = ex ? 'Edit Shipper' : 'Add Shipper';
  return (
    <FormPage title={title} crumbs={crumbs(ex ? [{ label: ex.name, href: `${P.shippers}/${ex.id}` }, { label: 'Edit' }] : [{ label: title }])} backTo={ex ? `${P.shippers}/${ex.id}` : P.shippers} dirty={form.dirty} saving={saving} onSave={save}>
      <L.FormSection icon="company" title="Business Details">
        <Grid>
          {ex ? <ReadOnlyF label="Shipper ID" value={ex.shipperId} hint="Generated by the system" /> : null}
          {ex ? <ReadOnlyF label="3-Character Code" value={ex.code} hint="Can’t be changed after saving" />
            : <F form={form} name="code" label="3-Character Code" required hint="Three letters, unique across Levotrade"><CodeText placeholder="e.g. ABC" maxLength={3} lettersOnly /></F>}
          <F form={form} name="name" label="Shipper Name" required><L.TextInput placeholder="Legal or trading name" /></F>
          {ex ? null : <F form={form} name="businessType" label="Business Type" required><L.SelectInput options={['Exporter']} placeholder="Select business type" /></F>}
        </Grid>
        <Grid>
          {ex ? <F form={form} name="businessType" label="Business Type" required><L.SelectInput options={['Exporter']} placeholder="Select business type" /></F> : null}
          <F form={form} name="ntn" label="Tax / NTN Number" required hint="Exactly 10 characters"><L.TextInput placeholder="e.g. 4210157-89" maxLength={10} /></F>
          <F form={form} name="strn" label="STRN"><L.TextInput placeholder="Sales tax registration number" /></F>
          {ex ? null : <StatusF form={form} />}
        </Grid>
        {ex ? <Grid><StatusF form={form} /><Spacer /><Spacer /></Grid> : null}
      </L.FormSection>

      <L.FormSection icon="location" title="Contact &amp; Address">
        <Grid>
          <F form={form} name="country" label="Country"><L.SelectInput options={COUNTRIES} placeholder="Select country" /></F>
          <F form={form} name="city" label="City"><L.SelectInput options={form.values.country === 'Pakistan' ? PK_CITIES : ['Dubai', 'Shanghai', 'London', 'New York']} placeholder="Select city" /></F>
          <F form={form} name="landline" label="Landline Number"><PkPhone placeholder="+92 21 12345678" /></F>
        </Grid>
        <Grid>
          <F form={form} name="address" label="Complete Address" span={2}><L.TextInput placeholder="Registered address" /></F>
          <F form={form} name="email" label="Email Address"><L.TextInput type="email" placeholder="accounts@company.com" /></F>
        </Grid>
      </L.FormSection>

      <L.FormSection icon="person" title="Point of Contact">
        <Grid>
          <F form={form} name="focalPerson" label="Focal Person Name"><L.TextInput placeholder="Day-to-day contact" /></F>
          <F form={form} name="focalMobile" label="Focal Person Mobile Number"><PkPhone placeholder="+92 300 1234567" /></F>
          <Spacer />
        </Grid>
        <Grid>
          <F form={form} name="signatoryName" label="Authorized Signatory Name"><L.TextInput placeholder="Person who signs for the shipper" /></F>
          <F form={form} name="signatoryCnic" label="Signatory CNIC / ID"><CnicInput /></F>
          <Spacer />
        </Grid>
      </L.FormSection>

      <L.FormSection icon="attachment" title="Uploads">
        <Grid>
          <UploadSlot title="Company Logo" caption="PNG, JPG or SVG · up to 2 MB" accept="image/*" value={form.values.logo} onChange={form.set('logo')} />
          <UploadSlot title="Letterhead" caption="PDF, PNG or JPG · up to 2 MB" accept="image/*,.pdf" value={form.values.letterhead} onChange={form.set('letterhead')} />
          <UploadSlot title="Signature" caption="PNG or JPG on white · up to 2 MB" accept="image/*" value={form.values.signature} onChange={form.set('signature')} />
        </Grid>
      </L.FormSection>
    </FormPage>
  );
}

/* ================= Shipper page ================= */
function ShipperPage() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const t = useToggle();
  const [modal, setModal] = useState<{ open: boolean; rec?: Premises }>({ open: false });
  const [preview, setPreview] = useState<StoredFile | null>(null);
  const s = db.shippers.find((x) => x.id === id);
  if (!s) return <NotFound module={TITLE} href={P.shippers} />;
  const premises = db.premises.filter((p) => p.shipperId === s.id);
  const rows = premises.map((p) => ({ id: p.id, status: p.status, title: p.title, city: p.city, address: p.address, rec: p }));
  type R = (typeof rows)[number];
  const files = [
    { key: 'logo', title: 'Company logo', f: s.logo },
    { key: 'letterhead', title: 'Letterhead', f: s.letterhead },
    { key: 'signature', title: 'Signature', f: s.signature },
  ].filter((x) => x.f) as { key: string; title: string; f: StoredFile }[];
  const download = (f: StoredFile) => {
    if (!f.dataUrl) { toast.info('Demo file', `${f.name} isn’t stored in this browser demo.`); return; }
    const a = document.createElement('a'); a.href = f.dataUrl; a.download = f.name; a.click();
  };
  return (
    <DetailPage
      title={s.name}
      crumbs={crumbs([{ label: s.name }])}
      status={<span className="ca-title-tags"><L.StatusBadge status={s.status} />{nlcTag}</span>}
      actions={recordActions({ active: s.status === 'active', onToggle: () => t.ask(s), onActivity: () => nav(`${P.shippers}/${s.id}/activity`), onEdit: () => nav(`${P.shippers}/${s.id}/edit`) })}
      tabs={[
        {
          id: 'details', label: 'Business Details',
          content: <DetailsGrid items={[
            { label: 'Shipper ID', value: <L.CopyText value={s.shipperId} /> },
            { label: '3-Character Code', value: <L.Tag label={s.code} variant="gray" /> },
            { label: 'Shipper Type', value: 'My Shipper (NLC)' },
            { label: 'Shipper Name', value: s.name },
            { label: 'Business Type', value: s.businessType },
            { label: 'Tax / NTN Number', value: s.ntn },
            { label: 'STRN', value: s.strn },
            { label: 'Status', value: <L.StatusBadge status={s.status} /> },
            ...auditItems(s),
          ]} />,
        },
        {
          id: 'contact', label: 'Contact & Address',
          content: <DetailsGrid items={[
            { label: 'Country', value: s.country, flag: FLAG[s.country] },
            { label: 'City', value: s.city },
            { label: 'Complete Address', value: s.address, span: 2 },
            { label: 'Landline Number', value: fmtPhone(s.landline) },
            { label: 'Email Address', value: s.email },
          ]} />,
        },
        {
          id: 'poc', label: 'Point of Contact',
          content: <DetailsGrid items={[
            { label: 'Focal Person Name', value: s.focalPerson },
            { label: 'Focal Person Mobile Number', value: fmtPhone(s.focalMobile) },
            { label: 'Authorized Signatory Name', value: s.signatoryName },
            { label: 'Signatory CNIC / ID', value: s.signatoryCnic },
          ]} />,
        },
        {
          id: 'uploads', label: 'Uploads', count: files.length,
          actions: [{ icon: 'upload', label: 'Change uploads', onClick: () => nav(`${P.shippers}/${s.id}/edit`) }],
          content: files.length ? (
            <div className="lt-doc-list ca-docs">
              {files.map((x) => (
                <L.DocumentRow key={x.key} title={x.title} name={x.f.name} size={x.f.size} type={/\.pdf$/i.test(x.f.name) ? 'pdf' : 'image'}
                  onView={() => setPreview(x.f)} onDownload={() => download(x.f)} />
              ))}
            </div>
          ) : (
            <L.EmptyState icon="upload_file" title="No uploads yet" description="Add the company logo, letterhead and signature from Edit." action={{ label: 'Edit Shipper', icon: 'edit', onClick: () => nav(`${P.shippers}/${s.id}/edit`) }} />
          ),
        },
        {
          id: 'premises', label: 'Premises', count: premises.length,
          actions: [{ icon: 'add', label: 'Add Premises', onClick: () => setModal({ open: true }) }],
          content: (
            <L.DataTableCard selectable={false} pageSize={10} rows={rows} tabs={STATUS_TABS(rows)} searchPlaceholder="Search premises, city or address"
              columns={[
                { id: 'title', label: 'Premises Title', priority: 'high', minWidth: 220 },
                { id: 'city', label: 'City', priority: 'high' },
                { id: 'address', label: 'Complete Address', priority: 'medium', minWidth: 280 },
                { id: 'status', label: 'Status', sticky: 'end', width: 160, render: statusCell<R>((r) => ({ status: r.status }), () => [{ id: 'edit', label: 'Edit', icon: 'edit' }], (r) => setModal({ open: true, rec: r.rec })) },
              ]}
              empty={<L.EmptyState icon="location_on" title="No premises yet" description="Add the places where cargo is loaded. They appear as Loading Location in Booking Info." action={{ label: 'Add Premises', icon: 'add', onClick: () => setModal({ open: true }) }} />}
            />
          ),
        },
      ]}
    >
      {t.el}
      {modal.open ? <PremisesModal shipper={s} rec={modal.rec} onClose={() => setModal({ open: false })} /> : null}
      {preview ? (
        <L.PdfPreviewDialog fileName={preview.name} title={preview.name} pages={1} onClose={() => setPreview(null)} onDownload={() => download(preview)}>
          {preview.dataUrl ? <div className="lt-pdf-page ca-img-page"><img src={preview.dataUrl} alt={preview.name} /></div> : undefined}
        </L.PdfPreviewDialog>
      ) : null}
    </DetailPage>
  );
}

function PremisesModal({ shipper, rec, onClose }: { shipper: Shipper; rec?: Premises; onClose: () => void }) {
  const { saving, run } = useSaving();
  const form = useForm<{ title: string; city: string; address: string; status: string }>(
    rec ? { title: rec.title, city: rec.city, address: rec.address, status: rec.status } : { title: '', city: '', address: '', status: 'active' },
    (v) => ({ title: req(v.title, 'Enter the premises title'), city: req(v.city, 'Select the city'), address: req(v.address, 'Enter the complete address') }),
  );
  const save = () => {
    if (!form.validate()) return;
    const v = form.values;
    run(() => {
      const data = { title: v.title.trim(), city: v.city, address: v.address.trim(), status: v.status as 'active' | 'inactive' };
      if (rec) {
        const next = { ...rec, ...data, ...meta.touch() };
        saveRecord('premises', next, false);
        const changes = diff(rec as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>, { title: 'Premises title', city: 'City', address: 'Complete address', status: 'Status' }, (k, x) => (k === 'status' ? statusLabel(String(x)) : String(x ?? '')));
        if (changes.length) addActivity({ module: MOD, recordId: shipper.id, action: 'updated', text: `updated premises ${data.title}`, changes });
        toast.success('Premises updated', data.title);
      } else {
        saveRecord('premises', { ...meta.create(), shipperId: shipper.id, ...data }, true);
        addActivity({ module: MOD, recordId: shipper.id, action: 'created', text: `added premises ${data.title} to ${shipper.name}` });
        toast.success('Premises added', `${data.title} · ${shipper.name}`);
      }
      onClose();
    });
  };
  return (
    <ModalForm open title={rec ? 'Edit Premises' : 'Add Premises'} description={shipper.name} dirty={form.dirty} saving={saving} onClose={onClose} onSave={save}>
      <Grid popup>
        <F form={form} name="title" label="Premises Title" required><L.TextInput placeholder="e.g. Korangi Cold Store" /></F>
        <F form={form} name="city" label="City" required><L.SelectInput options={PK_CITIES} placeholder="Select city" /></F>
      </Grid>
      <Grid popup>
        <F form={form} name="address" label="Complete Address" required span={2}><L.TextInput placeholder="Pickup or delivery address" /></F>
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
  const s = db.shippers.find((x) => x.id === id);
  if (!s) return <NotFound module={TITLE} href={P.shippers} />;
  return <ActivityPage title="Activity" crumbs={crumbs([{ label: s.name, href: `${P.shippers}/${s.id}` }, { label: 'Activity' }])} entries={db.activity.filter((a) => a.module === MOD && a.recordId === s.id)} />;
}

export const shipperRoutes = [
  { path: P.shippers, element: <ShipperList /> },
  { path: `${P.shippers}/new`, element: <ShipperForm /> },
  { path: `${P.shippers}/activity`, element: <ModuleActivity /> },
  { path: `${P.shippers}/:id`, element: <ShipperPage /> },
  { path: `${P.shippers}/:id/edit`, element: <ShipperForm /> },
  { path: `${P.shippers}/:id/activity`, element: <RecordActivity /> },
];

