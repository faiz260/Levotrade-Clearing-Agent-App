import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { L } from '../ds';
import { Shell } from '../app/Shell';
import { DiscardConfirm } from './Confirm';
import { downloadCsv, dayLabel, fmtDateTime, fmtTime } from '../lib/format';
import type { Activity } from '../store/types';

export interface Crumb { label: string; href?: string }
export const HOME: Crumb = { label: 'Home', href: '/' };

/* ---------- First-visit skeleton (loading state) ---------- */
const seen = new Set<string>();
export function useFirstLoad(key: string, ms = 450) {
  const [loading, setLoading] = useState(!seen.has(key));
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => { seen.add(key); setLoading(false); }, ms);
    return () => clearTimeout(t);
  }, [key, loading, ms]);
  return loading;
}

/* ---------- Row actions inside the status cell ---------- */
export interface RowAction { id: string; label: string; icon?: string; danger?: boolean; disabled?: boolean; disabledReason?: string; description?: string; separator?: boolean }
export function statusCell<R>(get: (r: R) => { status: string; label?: string }, actions: (r: R) => RowAction[], onAction: (r: R, id: string) => void) {
  return (row: R) => {
    const s = get(row);
    return (
      <div className="lt-cell-status">
        <L.StatusBadge status={s.status} label={s.label} />
        <L.RowActionsButton actions={actions(row)} onAction={(id: string) => onAction(row, id)} />
      </div>
    );
  };
}
export const STATUS_TABS = <R extends { status: string }>(rows: R[]) => [
  { id: 'all', label: 'All', count: rows.length },
  { id: 'active', label: 'Active', count: rows.filter((r) => r.status === 'active').length, filter: (r: R) => r.status === 'active' },
  { id: 'inactive', label: 'Inactive', count: rows.filter((r) => r.status === 'inactive').length, filter: (r: R) => r.status === 'inactive' },
];

/* ---------- Export (upload icon + label + chevron) ---------- */
export function ExportButton({ fileName, headers, rows }: { fileName: string; headers: string[]; rows: () => (string | number)[][] }) {
  return (
    <L.Popover align="end" width={220} ariaLabel="Export" trigger={<L.Button icon="upload" label="Export" menu />}>
      {(close: () => void) => (
        <L.ActionMenu
          static
          label="Export"
          actions={[
            { id: 'csv', label: 'CSV (.csv)', icon: 'table_chart' },
            { id: 'xls', label: 'Excel (.csv for Excel)', icon: 'table_chart' },
          ]}
          onSelect={() => { close(); downloadCsv(fileName + '.csv', headers, rows()); }}
        />
      )}
    </L.Popover>
  );
}

/* ---------- List page: header A → optional KPI cards → table card ---------- */
export function ListPage(p: {
  title: string;
  crumbs?: Crumb[];
  info?: string;
  /** Shown beside the title, e.g. the green New tag. */
  status?: ReactNode;
  actions?: ReactNode[];
  activityHref?: string;
  stats?: { id: string; icon: string; label: string; value: string | number }[];
  loadingKey: string;
  table: Record<string, unknown> & { rows: unknown[]; columns: unknown[] };
  empty: { icon: string; title: string; description: string; actionLabel?: string; onAction?: () => void };
}) {
  const nav = useNavigate();
  const loading = useFirstLoad(p.loadingKey);
  const empty = (
    <L.EmptyState
      icon={p.empty.icon}
      title={p.empty.title}
      description={p.empty.description}
      action={p.empty.actionLabel ? { label: p.empty.actionLabel, icon: 'add', variant: 'primary', onClick: p.empty.onAction } : undefined}
    />
  );
  const actions = [
    ...(p.activityHref ? [<L.Button key="act" icon="history" label="Activity" onClick={() => nav(p.activityHref!)} />] : []),
    ...(p.actions || []),
  ];
  return (
    <Shell>
      <L.PageHeader variant="list" breadcrumb={p.crumbs || [HOME, { label: p.title }]} title={p.title} status={p.status} info={p.info} actions={actions} />
      {p.stats ? <L.StatGroup items={p.stats} /> : null}
      <L.DataTableCard selectable={false} pageSize={10} {...p.table} loading={loading} empty={empty} />
    </Shell>
  );
}

/* ---------- Page form: header B → sections → sticky Discard / Save ---------- */
export function FormPage(p: {
  title: string;
  status?: ReactNode;
  crumbs: Crumb[];
  backTo: string;
  dirty: boolean;
  saving?: boolean;
  onSave: () => void;
  children: ReactNode;
  /** Pop-ups opened from the form (kept outside the <form> element). */
  overlays?: ReactNode;
}) {
  const nav = useNavigate();
  const [ask, setAsk] = useState(false);
  const leave = () => (p.dirty ? setAsk(true) : nav(p.backTo));
  return (
    <Shell width="form">
      <div className="lt-form ca-form">
        <L.PageHeader
          variant="detail"
          breadcrumb={p.crumbs}
          title={p.title}
          status={p.status}
          onBack={leave}
          backLabel={'Back to ' + (p.crumbs[p.crumbs.length - 2]?.label || 'list')}
          actions={[
            <L.Button key="discard" label="Discard" disabled={p.saving} onClick={leave} />,
            <L.Button key="save" variant="primary" icon="tick" label="Save" loading={p.saving} onClick={p.onSave} />,
          ]}
        />
        <form className="ca-form__sections" onSubmit={(e) => { e.preventDefault(); p.onSave(); }} noValidate>
          {p.children}
          <button type="submit" hidden />
        </form>
      </div>
      {p.overlays}
      <DiscardConfirm open={ask} onKeep={() => setAsk(false)} onDiscard={() => { setAsk(false); nav(p.backTo); }} />
    </Shell>
  );
}

/* ---------- Detail page: header B → optional details card → tabs ---------- */
export interface DetailTabDef { id: string; label: string; count?: number; actions?: Record<string, unknown>[]; content: ReactNode }
export function DetailPage(p: {
  title: string;
  crumbs: Crumb[];
  /** A status ({ status }) or a node (status badge + LC/NLC tag). */
  status?: { status: string; label?: string } | ReactNode;
  actions: ReactNode[];
  detailsCard?: ReactNode;
  tabs: DetailTabDef[];
  overflow?: RowAction[];
  onOverflowSelect?: (id: string) => void;
  children?: ReactNode;
}) {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || p.tabs[0]?.id;
  return (
    <Shell width="detail">
      <L.PageHeader variant="detail" breadcrumb={p.crumbs} title={p.title} status={p.status} actions={p.actions} overflow={p.overflow} onOverflowSelect={p.onOverflowSelect} />
      {p.detailsCard}
      <L.DetailTabs tabs={p.tabs} value={tab} onChange={(id: string) => setSp((s) => { s.set('tab', id); return s; }, { replace: true })} />
      {p.children}
    </Shell>
  );
}

/** Header actions in rule order: danger-soft (or success-soft) → secondary-outline → primary. */
export function recordActions(o: { active: boolean; canToggle?: boolean; toggleReason?: string; onToggle: () => void; onActivity: () => void; onEdit?: () => void; extra?: ReactNode[] }) {
  return [
    o.canToggle === false
      ? <L.Button key="tg" variant="danger-soft" icon="block" label="Deactivate" disabled disabledReason={o.toggleReason} />
      : o.active
        ? <L.Button key="tg" variant="danger-soft" icon="block" label="Deactivate" onClick={o.onToggle} />
        : <L.Button key="tg" variant="success-soft" icon="toggle_on" label="Activate" onClick={o.onToggle} />,
    <L.Button key="ac" icon="history" label="Activity" onClick={o.onActivity} />,
    ...(o.extra || []),
    ...(o.onEdit ? [<L.Button key="ed" variant="primary" icon="edit" label="Edit" onClick={o.onEdit} />] : []),
  ];
}

/* ---------- Details tab content ---------- */
export function DetailsGrid({ items, columns = 4 }: { items: { label: string; value?: ReactNode; flag?: string; span?: number }[]; columns?: number }) {
  return (
    <div className="ca-details">
      <L.DetailGrid columns={columns} items={items.map((i) => ({ ...i, span: i.span && i.span >= 3 ? columns : i.span, value: i.value === '' || i.value == null ? undefined : i.value }))} />
    </div>
  );
}
export function auditItems(r: { createdBy: string; createdAt: string; updatedBy: string; updatedAt: string }) {
  return [
    { label: 'Added by', value: r.createdBy },
    { label: 'Added On', value: fmtDateTime(r.createdAt) },
    { label: 'Last Updated', value: `${fmtDateTime(r.updatedAt)} by ${r.updatedBy}` },
  ];
}

/* ---------- Activity: a full page ---------- */
const ACTIONS = [
  { value: 'created', label: 'Created' }, { value: 'updated', label: 'Updated' }, { value: 'enabled', label: 'Activated' },
  { value: 'disabled', label: 'Deactivated' }, { value: 'email', label: 'Email' }, { value: 'deleted', label: 'Deleted' },
];
export function ActivityPage({ title, crumbs, entries }: { title: string; crumbs: Crumb[]; entries: Activity[] }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState<Record<string, string[]>>({});
  const [limit, setLimit] = useState(20);
  const users = useMemo(() => Array.from(new Set(entries.map((e) => e.user))), [entries]);
  const filters = [
    { id: 'action', label: 'Action', options: ACTIONS.filter((a) => entries.some((e) => e.action === a.value)) },
    { id: 'user', label: 'User', options: users.map((u) => ({ value: u, label: u })) },
    { id: 'date', label: 'Date', type: 'daterange', icon: 'calendar' },
  ];
  const sorted = [...entries].sort((a, b) => b.at.localeCompare(a.at));
  const shown = sorted.filter((e) => {
    if (q && !(e.user + ' ' + e.text + ' ' + (e.changes || []).map((c) => c.field + ' ' + c.from + ' ' + c.to).join(' ')).toLowerCase().includes(q.toLowerCase())) return false;
    if (f.action?.length && !f.action.includes(e.action)) return false;
    if (f.user?.length && !f.user.includes(e.user)) return false;
    if (f.date && (f.date[0] || f.date[1])) {
      const d = e.at.slice(0, 10);
      if (f.date[0] && d < f.date[0]) return false;
      if (f.date[1] && d > f.date[1]) return false;
    }
    return true;
  });
  const items = shown.slice(0, limit).map((e) => ({
    id: e.id, group: dayLabel(e.at), user: e.user, action: e.action, text: e.text, changes: e.changes,
    time: fmtTime(e.at), datetime: e.at, full: fmtDateTime(e.at),
  }));
  const filtering = !!q || Object.values(f).some((v) => v && v.length && (v[0] || v[1]));
  return (
    <Shell width="detail">
      <L.PageHeader variant="detail" breadcrumb={crumbs} title={title} />
      <section className="lt-card ca-activity">
        <L.FilterBar filters={filters} value={f} onChange={setF} searchValue={q} onSearch={setQ} searchPlaceholder="Search activity" />
        <div className="ca-activity__feed">
          {items.length ? <L.ActivityFeed items={items} />
            : filtering ? <L.NoResults query={q} onClear={() => { setQ(''); setF({}); }} />
              : <L.EmptyState icon="history" title="No activity yet" description="Changes to this record will be listed here." compact />}
          {shown.length > limit ? (
            <div className="ca-activity__more"><L.Button variant="ghost" size="sm" label="Load 20 more" onClick={() => setLimit(limit + 20)} /></div>
          ) : null}
        </div>
      </section>
    </Shell>
  );
}

/* ---------- Modal form (carrier, driver, premises, vessel) ---------- */
export function ModalForm({ open, title, description, dirty, saving, onClose, onSave, children, size = 'md' }: {
  open: boolean; title: string; description?: string; dirty: boolean; saving?: boolean; size?: 'sm' | 'md' | 'lg';
  onClose: () => void; onSave: () => void; children: ReactNode;
}) {
  return (
    <L.Modal
      open={open}
      title={title}
      description={description}
      size={size}
      dirty={dirty}
      loading={saving}
      onClose={onClose}
      onCancel
      cancelLabel="Discard"
      primary={{ label: 'Save', icon: 'save', onClick: onSave }}
    >
      <form onSubmit={(e) => { e.preventDefault(); onSave(); }} noValidate className="ca-modal-form">
        {children}
        <button type="submit" hidden />
      </form>
    </L.Modal>
  );
}

/** Simulated save latency so the loading state shows. */
export function useSaving() {
  const [saving, setSaving] = useState(false);
  const run = (fn: () => void, ms = 600) => {
    setSaving(true);
    setTimeout(() => { fn(); setSaving(false); }, ms);
  };
  return { saving, run };
}
