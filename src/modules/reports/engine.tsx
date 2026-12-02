import { useMemo, useState, type ReactNode } from 'react';
import { L, toast } from '../../ds';
import { Shell } from '../../app/Shell';
import { getDb, useDb } from '../../store/db';
import type { DB } from '../../store/types';
import { HOME } from '../../engine/pages';
import { PrintablePdf } from '../../engine/print';
import { NewTag, type NewFeature } from '../../engine/newTag';
import { CA_COMPANY } from '../../store/orderRef';
import { todayISO } from '../../lib/format';
import { dmy } from '../settlement/calc';

/* System Reports (FR-13): one engine for the eight read-only reports.
   Filters → Generate → KPI cards, sortable paginated table with serial numbers, totals over every matching row,
   optional expandable detail and extra sections; Export PDF (letterhead, filters, repeated headers, page numbers)
   and Export Excel (.xlsx, numeric cells, a worksheet per section). Nothing here writes to the store. */

export type Val = string | number | null | undefined;
export interface RCol<R> {
  id: string; label: string;
  /** Number column: right-aligned, numeric in Excel, shown with 2 decimals unless int. */
  num?: boolean; int?: boolean;
  /** ISO date value: sorted as a date, shown DD-MM-YYYY everywhere. */
  date?: boolean;
  width?: number; minWidth?: number; priority?: 'high' | 'medium' | 'low';
  get: (r: R) => Val;
  render?: (r: R) => ReactNode;
}
export interface RFilter {
  id: string; label: string; type: 'date' | 'select' | 'text';
  options?: (db: DB) => { value: string; label: string }[];
  placeholder?: string;
  def?: () => string;
}
export interface RTable<T = any> { title: string; cols: RCol<T>[]; rows: T[]; note?: string }
export interface RResult<R, D = any> {
  rows: R[];
  kpis: { id: string; icon: string; label: string; value: string | number }[];
  totals: { label: string; value: Val; strong?: boolean; int?: boolean }[];
  detail?: { title: (r: R) => string; key: (r: R) => string; cols: RCol<D>[]; rows: (r: R) => D[]; empty?: string };
  sections?: RTable[];
  note?: string;
}
export interface ReportDef<R = any, D = any> {
  id: string; uc: string; title: string; slug: string; icon: string; blurb: string;
  isNew?: NewFeature;
  filters: RFilter[];
  /** Pairs [from, to] validated together. */
  ranges?: [string, string][];
  cols: RCol<R>[];
  rowId: (r: R) => string;
  defaultSort?: { id: string; dir: 'asc' | 'desc' };
  run: (db: DB, f: Record<string, string>) => RResult<R, D>;
}

export const REPORTS_BASE = '/system-reports';
export const num2 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtVal = (v: Val, c?: { num?: boolean; int?: boolean; date?: boolean }) =>
  v === null || v === undefined || v === '' ? 'N/A' : typeof v === 'number' ? (c?.int ? v.toLocaleString('en-US') : num2(v)) : c?.date ? dmy(v) : v;
export const pkr = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;

function defaults(def: ReportDef) {
  const f: Record<string, string> = {};
  def.filters.forEach((x) => { f[x.id] = x.def ? x.def() : ''; });
  return f;
}
function filterText(def: ReportDef, db: DB, f: Record<string, string>) {
  return def.filters.map((x) => {
    const v = f[x.id];
    const shown = !v ? 'All' : x.type === 'date' ? dmy(v) : x.type === 'select' ? x.options?.(db).find((o) => o.value === v)?.label || v : `“${v}”`;
    return { label: x.label, value: shown };
  });
}
function sortRows<R>(rows: R[], cols: RCol<R>[], sort: { id: string; dir: 'asc' | 'desc' } | null) {
  if (!sort) return rows;
  const c = cols.find((x) => x.id === sort.id);
  if (!c) return rows;
  const k = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = c.get(a), y = c.get(b);
    if (x === y) return 0;
    if (x === null || x === undefined || x === '') return 1;
    if (y === null || y === undefined || y === '') return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * k;
  });
}

/* ================= Screen ================= */
export function ReportPage({ def }: { def: ReportDef }) {
  const db = useDb();
  const [draft, setDraft] = useState(() => defaults(def));
  const [applied, setApplied] = useState(() => defaults(def));
  const [stamp, setStamp] = useState(() => new Date());
  const [tried, setTried] = useState(false);
  const [sort, setSort] = useState(def.defaultSort || null);
  const [pdf, setPdf] = useState(false);

  const errs = (f: Record<string, string>) => {
    const e: Record<string, string> = {};
    (def.ranges || []).forEach(([a, b]) => { if (f[a] && f[b] && f[a] > f[b]) e[b] = 'The To date can’t be before the From date'; });
    def.filters.filter((x) => x.type === 'date' && f[x.id] && f[x.id] > todayISO() && /asOf/i.test(x.id)).forEach((x) => { e[x.id] = 'The As of date can’t be in the future'; });
    return e;
  };
  const e = tried ? errs(draft) : {};

  // One data snapshot per generation: screen, PDF and Excel all come from this result.
  const { result, failed } = useMemo(() => {
    try { return { result: def.run(getDb(), applied), failed: null as string | null }; } catch (err) { return { result: null, failed: String(err) }; }
  }, [applied, stamp]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = result ? sortRows(result.rows, def.cols, sort).map((r, i) => ({ __sr: i + 1, __id: def.rowId(r), r })) : [];
  type Row = (typeof rows)[number];

  const generate = () => {
    setTried(true);
    const ee = errs(draft);
    if (Object.keys(ee).length) { document.getElementById('rf-' + Object.keys(ee)[0])?.querySelector<HTMLElement>('input,select')?.focus(); return; }
    setApplied({ ...draft }); setStamp(new Date());
  };
  const reset = () => { const d = defaults(def); setDraft(d); setApplied(d); setTried(false); setStamp(new Date()); setSort(def.defaultSort || null); };
  const ftext = filterText(def, db, applied);
  const noRows = !result || !result.rows.length;

  const exportXlsx = async () => {
    if (!result || noRows) return;
    try {
      await exportExcel(def, result, sortRows(result.rows, def.cols, sort), ftext, stamp);
      toast.success('Excel exported', `${fileBase(def, stamp)}.xlsx`);
    } catch { toast.danger('Excel export failed', 'Nothing was changed. Try again.'); }
  };
  const header = (c: RCol<any>) => (
    <button type="button" className={'ca-rpt-sort' + (sort?.id === c.id ? ' is-on' : '')} onClick={() => setSort(sort?.id === c.id ? { id: c.id, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { id: c.id, dir: c.num ? 'desc' : 'asc' })}
      aria-label={`Sort by ${c.label}`}>
      {c.label}<L.Icon name={sort?.id === c.id ? (sort.dir === 'asc' ? 'expand_less' : 'expand_more') : 'unfold_more'} size={14} />
    </button>
  );

  return (
    <Shell>
      <L.PageHeader variant="list" breadcrumb={[HOME, { label: 'System Reports', href: REPORTS_BASE }, { label: def.title }]} title={def.title}
        status={def.isNew ? <NewTag features={[def.isNew]} /> : undefined} info={def.blurb}
        actions={[
          <L.Button key="pdf" icon="picture_as_pdf" label="Export PDF" disabled={noRows} disabledReason="Generate a report with records first" onClick={() => setPdf(true)} />,
          <L.Button key="xls" variant="primary" icon="table_chart" label="Export Excel" disabled={noRows} disabledReason="Generate a report with records first" onClick={exportXlsx} />,
        ]} />

      <section className="lt-card ca-rpt-filters" aria-label="Report filters">
        <div className="ca-rpt-filters__grid">
          {def.filters.map((x) => (
            <div key={x.id} className="ca-field" id={'rf-' + x.id}>
              <L.Field label={x.label} error={e[x.id]}>
                {x.type === 'date' ? <L.DatePicker value={draft[x.id]} onChange={(v: string) => setDraft({ ...draft, [x.id]: v || '' })} />
                  : x.type === 'select' ? <L.SelectInput value={draft[x.id]} placeholder="All" options={[{ value: '', label: 'All' }, ...(x.options?.(db) || [])]} onChange={(v: string) => setDraft({ ...draft, [x.id]: v })} />
                  : <L.TextInput value={draft[x.id]} placeholder={x.placeholder || 'All'} onChange={(v: string) => setDraft({ ...draft, [x.id]: v })} />}
              </L.Field>
            </div>
          ))}
        </div>
        <div className="ca-rpt-filters__btns">
          <L.Button variant="ghost" label="Reset" onClick={reset} />
          <L.Button variant="primary" icon="bar_chart" label="Generate" onClick={generate} />
        </div>
      </section>

      <div className="ca-rpt-meta">
        <span><b>Filters:</b> {ftext.map((x) => `${x.label}: ${x.value}`).join(' · ')}</span>
        <span>Generated {dmy(stamp.toISOString())} {String(stamp.getHours()).padStart(2, '0')}:{String(stamp.getMinutes()).padStart(2, '0')} · All amounts in PKR</span>
      </div>

      {failed ? (
        <L.EmptyState icon="error" title="The report couldn’t be generated" description="No records were changed. Check the filters and try again." action={{ label: 'Retry', icon: 'refresh', variant: 'primary', onClick: () => setStamp(new Date()) }} />
      ) : result ? (
        <>
          <L.StatGroup items={result.kpis} />
          <L.DataTableCard selectable={false} pageSize={10} rows={rows} getRowId={(x: Row) => x.__id} className="ca-rpt-table"
            columns={[
              { id: '__sr', label: 'Sr.', width: 56, locked: true, render: (x: Row) => <span className="type-table-cell ca-muted">{x.__sr}</span> },
              ...def.cols.map((c) => ({
                id: c.id, label: header(c), align: c.num ? 'right' : undefined, width: c.width, minWidth: c.minWidth, priority: c.priority || 'high',
                render: (x: Row) => (c.render ? c.render(x.r) : <span className={'type-table-cell' + (c.get(x.r) === null || c.get(x.r) === undefined || c.get(x.r) === '' ? ' ca-muted' : '')}>{fmtVal(c.get(x.r), c)}</span>),
              })),
            ]}
            renderExpanded={result.detail ? (x: Row) => <DetailTray d={result.detail!} r={x.r} /> : undefined}
            empty={<L.EmptyState icon="search_off" title="No records found" description="No records match these filters. Change the filters and generate again." />}
          />
          {result.rows.length ? (
            <section className="lt-card ca-rpt-totals" aria-label="Summary totals">
              <div className="ca-rpt-totals__head"><b>Summary totals</b><span className="ca-muted">Totals include all {result.rows.length} matching record{result.rows.length === 1 ? '' : 's'}, not just this page.</span></div>
              <dl>{result.totals.map((t) => <div key={t.label} className={t.strong ? 'is-strong' : ''}><dt>{t.label}</dt><dd>{typeof t.value === 'number' ? (t.int ? t.value.toLocaleString('en-US') : `PKR ${num2(t.value)}`) : fmtVal(t.value)}</dd></div>)}</dl>
            </section>
          ) : null}
          {(result.sections || []).map((s) => (
            <L.DetailSection key={s.title} icon="table_chart" title={s.title} className="ca-rpt-section">
              {s.rows.length ? <SimpleTable t={s} /> : <p className="ca-muted">No records found.</p>}
              {s.note ? <p className="ca-rpt-note">{s.note}</p> : null}
            </L.DetailSection>
          ))}
          {result.note ? <p className="ca-rpt-note">{result.note}</p> : null}
        </>
      ) : null}
      {pdf && result ? <ReportPdf def={def} result={result} rows={sortRows(result.rows, def.cols, sort)} ftext={ftext} stamp={stamp} onClose={() => setPdf(false)} /> : null}
    </Shell>
  );
}

function DetailTray<R, D>({ d, r }: { d: NonNullable<RResult<R, D>['detail']>; r: R }) {
  const rows = d.rows(r);
  return (
    <div className="ca-rpt-detail">
      <div className="ca-rpt-detail__title">{d.title(r)}</div>
      {rows.length ? <SimpleTable t={{ title: '', cols: d.cols, rows }} /> : <p className="ca-muted">{d.empty || 'No detail recorded.'}</p>}
    </div>
  );
}
export function SimpleTable({ t }: { t: RTable }) {
  return (
    <div className="ca-rpt-simple-wrap">
      <table className="ca-rpt-simple">
        <thead><tr>{t.cols.map((c) => <th key={c.id} className={c.num ? 'is-num' : ''}>{c.label}</th>)}</tr></thead>
        <tbody>{t.rows.map((r, i) => <tr key={i}>{t.cols.map((c) => <td key={c.id} className={c.num ? 'is-num' : ''}>{c.render ? c.render(r) : fmtVal(c.get(r), c)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/* ================= Export: PDF ================= */
const fileBase = (def: ReportDef, at: Date) => `${def.title.replace(/[^A-Za-z0-9]+/g, '_')}_${dmy(at.toISOString())}`;
const ROWS_PER_PAGE = 13;
interface Block { title?: string; cols: RCol<any>[]; rows: any[]; sr?: boolean }

function ReportPdf({ def, result, rows, ftext, stamp, onClose }: { def: ReportDef; result: RResult<any>; rows: any[]; ftext: { label: string; value: string }[]; stamp: Date; onClose: () => void }) {
  const pages = useMemo(() => buildPdfPages(def, result, rows, ftext, stamp), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <PrintablePdf fileName={`${fileBase(def, stamp)}.pdf`} title={`${def.title} · PDF`} generating={{ title: 'Generating report PDF…', text: `${rows.length} record${rows.length === 1 ? '' : 's'}` }}
      pages={pages} pageClass="ca-doc--land" onClose={onClose} delay={500} />
  );
}
function buildPdfPages(def: ReportDef, result: RResult<any>, rows: any[], ftext: { label: string; value: string }[], stamp: Date): ReactNode[] {
  const blocks: Block[] = [{ cols: def.cols, rows, sr: true }];
  (result.sections || []).forEach((s) => s.rows.length && blocks.push({ title: s.title, cols: s.cols, rows: s.rows }));
  if (result.detail) {
    const d = result.detail;
    const all = rows.flatMap((r) => d.rows(r).map((x) => ({ __parent: d.key(r), ...x })));
    if (all.length) blocks.push({ title: 'Detail', cols: [{ id: '__parent', label: 'Reference', get: (x: any) => x.__parent } as RCol<any>, ...d.cols], rows: all });
  }
  // Paginate: tables split across pages with their header repeated.
  // Wide tables wrap more, so each of their rows takes more room.
  const pages: { block: Block; rows: any[]; start: number; cont: boolean }[][] = [[]];
  let room = ROWS_PER_PAGE;
  blocks.forEach((b) => {
    const cost = b.cols.length > 9 ? 1.7 : b.cols.length > 6 ? 1.25 : 1;
    let i = 0;
    if (b.title) { if (room < 4) { pages.push([]); room = ROWS_PER_PAGE; } room -= 1.5; }
    while (i < b.rows.length) {
      if (room < 1 + cost) { pages.push([]); room = ROWS_PER_PAGE; }
      const take = Math.max(1, Math.min(Math.floor((room - 1) / cost), b.rows.length - i));
      pages[pages.length - 1].push({ block: b, rows: b.rows.slice(i, i + take), start: i, cont: i > 0 });
      i += take; room -= take * cost + 1;
    }
  });
  if (room < 5) pages.push([]);
  const lastTotals = (
    <table className="ca-doc-grid ca-rpt-pdf-totals"><tbody>
      {result.totals.map((t) => <tr key={t.label} className={t.strong ? 'is-strong' : ''}><td>{t.label}</td><td className="is-num">{typeof t.value === 'number' ? (t.int ? t.value.toLocaleString('en-US') : num2(t.value)) : fmtVal(t.value)}</td></tr>)}
    </tbody></table>
  );
  return pages.map((parts, pi) => (
    <div className="ca-rpt-pdf" key={pi}>
      <header className="ca-mi-head">
        {CA_COMPANY.logo ? <img src={CA_COMPANY.logo} alt="" className="ca-mi-head__logo" /> : null}
        <div className="ca-mi-head__co"><div className="ca-doc-head__name">{CA_COMPANY.name}</div><div>{CA_COMPANY.address}</div><div>Phone {CA_COMPANY.phone} · {CA_COMPANY.email} · N.T.N. {CA_COMPANY.ntn}</div></div>
        <div className="ca-rpt-pdf__title"><b>{def.title}</b><span>Generated {dmy(stamp.toISOString())} {String(stamp.getHours()).padStart(2, '0')}:{String(stamp.getMinutes()).padStart(2, '0')}</span></div>
      </header>
      <p className="ca-rpt-pdf__filters"><b>Filters:</b> {ftext.map((x) => `${x.label}: ${x.value}`).join(' · ')} · All amounts in PKR</p>
      {parts.map((p, k) => (
        <div key={k}>
          {p.block.title ? <div className="ca-rpt-pdf__sec">{p.block.title}{p.cont ? ' (continued)' : ''}</div> : null}
          <table className="ca-doc-grid ca-rpt-pdf__table">
            <thead><tr>{p.block.sr ? <th>Sr.</th> : null}{p.block.cols.map((c) => <th key={c.id} className={c.num ? 'is-num' : ''}>{c.label}</th>)}</tr></thead>
            <tbody>{p.rows.map((r, i) => <tr key={i}>{p.block.sr ? <td>{p.start + i + 1}</td> : null}{p.block.cols.map((c) => <td key={c.id} className={c.num ? 'is-num' : ''}>{fmtVal(c.get(r), c)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ))}
      {pi === pages.length - 1 ? <><div className="ca-rpt-pdf__sec">Summary totals</div>{lastTotals}{result.note ? <p className="ca-doc-small">{result.note}</p> : null}</> : null}
      <footer className="ca-mi-foot"><span>{CA_COMPANY.name} · {def.title} · read-only report; no records were changed</span><span className="ca-mi-foot__brand">Powered by <b>LEVOTRADE</b></span></footer>
    </div>
  ));
}

/* ================= Export: Excel (.xlsx) ================= */
async function exportExcel(def: ReportDef, result: RResult<any>, rows: any[], ftext: { label: string; value: string }[], stamp: Date) {
  const XLSX = await import('xlsx');
  const cell = (v: Val, c?: RCol<any>) => (v === null || v === undefined || v === '' ? 'N/A' : typeof v === 'number' ? v : c?.date ? dmy(v) : c?.num && !isNaN(Number(v)) ? Number(v) : v);
  const head = [[CA_COMPANY.name], [def.title], [`Generated ${dmy(stamp.toISOString())} ${String(stamp.getHours()).padStart(2, '0')}:${String(stamp.getMinutes()).padStart(2, '0')}`], ...ftext.map((x) => [x.label, x.value]), ['All amounts in PKR'], []];
  const wb = XLSX.utils.book_new();
  const main = [...head, ['Sr.', ...def.cols.map((c) => c.label)], ...rows.map((r, i) => [i + 1, ...def.cols.map((c) => cell(c.get(r), c))]), [], ['Summary totals'], ...result.totals.map((t) => [t.label, typeof t.value === 'number' ? t.value : fmtVal(t.value)])];
  const ws = XLSX.utils.aoa_to_sheet(main);
  ws['!cols'] = [{ wch: 6 }, ...def.cols.map((c) => ({ wch: Math.max(12, Math.min(40, c.label.length + 6)) }))];
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  (result.sections || []).forEach((s) => {
    const sh = XLSX.utils.aoa_to_sheet([[s.title], [], s.cols.map((c) => c.label), ...s.rows.map((r) => s.cols.map((c) => cell(c.get(r), c)))]);
    XLSX.utils.book_append_sheet(wb, sh, s.title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  });
  if (result.detail) {
    const d = result.detail;
    const detail = [['Reference', ...d.cols.map((c) => c.label)], ...rows.flatMap((r) => d.rows(r).map((x) => [d.key(r), ...d.cols.map((c) => cell(c.get(x), c))]))];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(detail), 'Detail');
  }
  XLSX.writeFile(wb, `${fileBase(def, stamp)}.xlsx`);
}

/* ================= Reports landing ================= */
export function ReportsHome({ reports }: { reports: ReportDef[] }) {
  return (
    <Shell>
      <L.PageHeader variant="list" breadcrumb={[HOME, { label: 'System Reports' }]} title="System Reports" info="Read-only reports. Generating or exporting a report never creates bills, settlements or ledger postings." />
      <div className="ca-rpt-grid">
        {reports.map((r) => (
          <a key={r.id} className="lt-card ca-rpt-card" href={`${REPORTS_BASE}/${r.slug}`}>
            <span className="ca-rpt-card__icon"><L.Icon name={r.icon} /></span>
            <span className="ca-rpt-card__body"><span className="ca-rpt-card__title">{r.title}{r.isNew ? <NewTag features={[r.isNew]} compact /> : null}</span><span className="ca-rpt-card__text">{r.blurb}</span></span>
            <span className="ca-rpt-card__uc">{r.uc}</span>
          </a>
        ))}
      </div>
    </Shell>
  );
}
