import { useState, type ReactNode } from 'react';
import { L } from '../../ds';
import { money } from '../billing/calc';
import { kindTag } from '../orders/lists';
import { dmy, withRunning, type Txn } from './calc';

/** Ledger transactions with From / To filter. Filtering keeps the opening balance, so running balances stay true. */
export function TxnTable({ txns, sign = 1, showKind, balanceLabel, empty }: { txns: Txn[]; sign?: 1 | -1; showKind?: boolean; balanceLabel?: (n: number) => ReactNode; empty: ReactNode }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState({ from: '', to: '' });
  const r = withRunning(txns, applied.from, applied.to, sign);
  const bal = (n: number) => (balanceLabel ? balanceLabel(n) : money(n));
  const rows = [
    ...(applied.from ? [{ id: '__opening', date: applied.from, ref: '', type: 'Opening Balance', tone: 'debit' as const, description: `Balance brought forward before ${dmy(applied.from)}`, debit: 0, credit: 0, balance: r.opening, kind: undefined }] : []),
    ...r.rows,
  ];
  type Row = (typeof rows)[number];
  const filtered = !!(applied.from || applied.to);
  const typeBadge = (t: Row) => (t.id === '__opening' ? <span className="type-table-cell ca-strong">Opening Balance</span>
    : <L.StatusBadge status={t.tone === 'debit' ? 'pending' : 'paid'} tone={t.tone === 'debit' ? (t.type === 'Additional Expense' ? 'warning' : 'info') : 'success'} label={t.type} />);
  return (
    <div className="ca-txn">
      <div className="ca-txn__filter">
        <div className="ca-field" id="f-from"><L.Field label="From Date"><L.DatePicker value={from} onChange={(v: string) => setFrom(v || '')} /></L.Field></div>
        <div className="ca-field" id="f-to"><L.Field label="To Date"><L.DatePicker value={to} onChange={(v: string) => setTo(v || '')} /></L.Field></div>
        <div className="ca-txn__btns">
          <L.Button variant="primary" icon="filter_alt" label="Filter" disabled={!from && !to} disabledReason="Select a From or To date" onClick={() => setApplied({ from, to })} />
          <L.Button label="Clear" disabled={!filtered && !from && !to} onClick={() => { setFrom(''); setTo(''); setApplied({ from: '', to: '' }); }} />
        </div>
        <div className="ca-txn__sum">
          {filtered ? <span>Opening <b>PKR {bal(r.opening)}</b></span> : null}
          <span>{filtered ? 'Closing' : 'Balance'} <b>PKR {bal(r.closing)}</b></span>
        </div>
      </div>
      <L.DataTableCard selectable={false} pageSize={10} rows={rows} searchPlaceholder="Search reference or description"
        columns={[
          { id: 'date', label: 'Date', priority: 'high', width: 100, render: (t: Row) => <span className="type-table-cell">{dmy(t.date)}</span> },
          { id: 'ref', label: 'Reference ID', priority: 'high', width: 150, render: (t: Row) => (t.ref ? ('href' in t && t.href ? <a className="ca-link" href={t.href}>{t.ref}</a> : <span className="type-table-cell">{t.ref}</span>) : <span className="ca-muted">—</span>) },
          { id: 'type', label: 'Transaction Type', priority: 'high', width: 150, render: typeBadge },
          ...(showKind ? [{ id: 'kind', label: 'Type', priority: 'high', width: 64, render: (t: Row) => (t.kind ? kindTag(t.kind) : <span className="ca-muted">—</span>) }] : []),
          { id: 'description', label: 'Description', priority: 'high', minWidth: 180, render: (t: Row) => <span className="type-table-cell ca-wrap">{t.description}</span> },
          { id: 'debit', label: 'Debit (PKR)', align: 'right', priority: 'high', render: (t: Row) => (t.debit ? <span className="type-table-cell">{money(t.debit, '')}</span> : <span className="ca-muted">—</span>) },
          { id: 'credit', label: 'Credit (PKR)', align: 'right', priority: 'high', render: (t: Row) => (t.credit ? <span className="type-table-cell">{money(t.credit, '')}</span> : <span className="ca-muted">—</span>) },
          { id: 'balance', label: 'Balance (PKR)', align: 'right', priority: 'high', render: (t: Row) => <span className="type-table-cell ca-strong">{bal(t.balance)}</span> },
        ]}
        empty={empty}
      />
    </div>
  );
}

/** Simulated upload: name and size only. */
export function FileSlot({ id, value, onChange }: { id: string; value?: { name: string; size: number } | null; onChange: (f: { name: string; size: number } | null) => void }) {
  return value
    ? <L.FileList files={[{ name: value.name, size: value.size, status: 'done' }]} columns={1} onRemove={() => onChange(null)} />
    : <L.UploadField id={id} accept=".pdf,image/*" onFile={(f: { name: string; size: number }) => onChange({ name: f.name, size: f.size })} />;
}
