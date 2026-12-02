import { useEffect, useState } from 'react';
import { L, toast } from '../../ds';
import { useDb } from '../../store/db';
import { ExportButton, HOME, ListPage, ModalForm } from '../../engine/pages';
import { todayISO } from '../../lib/format';
import { LEDGER } from '../billing/actions';
import { money } from '../billing/calc';
import { shipperRef, shipperView } from '../orders/logic';
import { kindTag } from '../orders/lists';
import { ADDITIONAL, dmy } from './calc';
import { addEntry } from './actions';

const TITLE = 'Additional Entry';

/* ================= Additional Entry: Additional Expenses & Discounts (FR-11-UC-06) ================= */
export function AdditionalEntryList() {
  const db = useDb();
  const [add, setAdd] = useState(false);
  const rows = (db.adjustments || []).map((a) => ({
    id: a.id, entryId: a.entryId, date: a.date, kind: a.shipperKind, ref: shipperRef(a.shipperKind, a.shipperId), shipper: shipperView(db, a.shipperKind, a.shipperId)?.name || '—',
    type: a.type, head: a.head, amount: a.amount, by: a.createdBy,
  })).sort((a, b) => b.date.localeCompare(a.date) || b.entryId.localeCompare(a.entryId));
  type Row = (typeof rows)[number];
  const sum = (t: 'expense' | 'discount') => rows.filter((r) => r.type === t).reduce((s, r) => s + r.amount, 0);
  const whole = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;
  return (
    <>
      <ListPage
        title={TITLE}
        info="Additional expenses and discounts against a shipper. They adjust the shipper’s balance without changing any order or invoice."
        loadingKey="additional-entries"
        crumbs={[HOME, { label: 'Shipper\u2019s Ledger', href: LEDGER }, { label: TITLE }]}
        activityHref={`${ADDITIONAL}/activity`}
        stats={[
          { id: 'n', icon: 'account_balance', label: 'Entries', value: rows.length },
          { id: 'ex', icon: 'add_circle', label: 'Additional expenses', value: whole(sum('expense')) },
          { id: 'ds', icon: 'remove', label: 'Discounts', value: whole(sum('discount')) },
          { id: 'net', icon: 'stat-money', label: 'Net effect on receivables', value: whole(sum('expense') - sum('discount')) },
        ]}
        actions={[
          <ExportButton key="ex" fileName="additional-entries" headers={['Entry ID', 'Date', 'Shipper', 'Shipper Type', 'Type', 'Account Head', 'Amount (PKR)']}
            rows={() => rows.map((r) => [r.entryId, dmy(r.date), r.shipper, r.kind, r.type === 'expense' ? 'Additional Expense' : 'Discount', r.head, r.amount])} />,
          <L.Button key="add" variant="primary" icon="add" label="Add" onClick={() => setAdd(true)} />,
        ]}
        table={{
          rows,
          searchPlaceholder: 'Search entry ID, shipper or account head',
          tabs: [
            { id: 'all', label: 'All', count: rows.length },
            { id: 'ex', label: 'Additional Expenses', count: rows.filter((r) => r.type === 'expense').length, filter: (r: Row) => r.type === 'expense' },
            { id: 'ds', label: 'Discounts', count: rows.filter((r) => r.type === 'discount').length, filter: (r: Row) => r.type === 'discount' },
          ],
          filters: [
            { id: 'kind', label: 'Shipper Type', options: [{ value: 'NLC', label: 'My Shippers (NLC)' }, { value: 'LC', label: 'Levotrade Shippers (LC)' }] },
            { id: 'date', label: 'Date (From – To)', type: 'daterange', icon: 'calendar' },
          ],
          columns: [
            { id: 'entryId', label: 'Entry ID', priority: 'high', width: 150, sticky: 'start', locked: true, render: (r: Row) => <span className="type-table-cell ca-strong">{r.entryId}</span> },
            { id: 'date', label: 'Date', priority: 'high', width: 120, render: (r: Row) => <span className="type-table-cell">{dmy(r.date)}</span> },
            { id: 'shipper', label: 'Shipper', priority: 'high', minWidth: 220, render: (r: Row) => <span className="ca-inline"><a className="ca-link" href={`${LEDGER}/${r.ref}`}>{r.shipper}</a>{kindTag(r.kind)}</span> },
            { id: 'type', label: 'Type', priority: 'high', width: 180, render: (r: Row) => <L.StatusBadge status={r.type === 'expense' ? 'pending' : 'paid'} tone={r.type === 'expense' ? 'warning' : 'success'} label={r.type === 'expense' ? 'Additional Expense' : 'Discount'} /> },
            { id: 'head', label: 'Account Head', priority: 'medium', minWidth: 200 },
            { id: 'amount', label: 'Amount (PKR)', align: 'right', priority: 'high', render: (r: Row) => <span className="type-table-cell">{r.type === 'discount' ? '−' : '+'}{r.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span> },
          ],
        }}
        empty={{ icon: 'account_balance', title: 'No entries yet', description: 'Add an additional expense or a discount against a shipper.', actionLabel: 'Add', onAction: () => setAdd(true) }}
      />
      <AddEntry open={add} onClose={() => setAdd(false)} />
    </>
  );
}

function AddEntry({ open, onClose }: { open: boolean; onClose: () => void }) {
  const db = useDb();
  const blank = { kind: '', shipper: '', date: todayISO(), type: '', head: '', amount: null as number | null, remarks: '' };
  const [v, setV] = useState(blank);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setV(blank); setTried(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = v.kind === 'NLC' ? db.shippers.filter((s) => s.status === 'active').map((s) => ({ value: s.id, label: s.name })) : v.kind === 'LC' ? db.lcShippers.map((s) => ({ value: s.id, label: s.name })) : [];
  const errs: Record<string, string> = {
    kind: !v.kind ? 'Select the shipper type' : '',
    shipper: !v.shipper ? 'Select the shipper' : '',
    date: !v.date ? 'Select the date' : '',
    type: !v.type ? 'Select Additional Expense or Discount' : '',
    head: !v.head.trim() ? 'Enter the account head, for example BL Surrender Charges' : '',
    amount: !(v.amount && v.amount > 0) ? 'Enter an amount greater than zero' : '',
  };
  const e = (k: string) => (tried ? errs[k] : '');
  const save = () => {
    setTried(true);
    const first = Object.keys(errs).find((k) => errs[k]);
    if (first) { document.getElementById('f-' + first)?.querySelector<HTMLElement>('input,select,button')?.focus(); return; }
    setSaving(true);
    setTimeout(() => {
      const r = addEntry({ shipperKind: v.kind as 'LC' | 'NLC', shipperId: v.shipper, date: v.date, type: v.type as 'expense' | 'discount', head: v.head.trim(), amount: v.amount!, remarks: v.remarks.trim() });
      setSaving(false);
      if (!r) return;
      onClose();
      const name = shipperView(db, v.kind as 'LC' | 'NLC', v.shipper)?.name;
      toast.success(`${v.type === 'expense' ? 'Additional expense' : 'Discount'} added · ${r.entryId}`, `${money(v.amount)} ${v.type === 'expense' ? 'added to' : 'taken off'} ${name}’s balance`);
    }, 500);
  };
  return (
    <ModalForm open={open} size="md" title="Add Additional Expense or Discount" description="Applied once at shipper level. Orders and invoices don’t change."
      dirty={JSON.stringify(v) !== JSON.stringify(blank)} saving={saving} onClose={onClose} onSave={save}>
      <div className="ca-modal-grid">
        <div className="ca-field" id="f-kind"><L.Field label="Shipper Type" required error={e('kind')}><L.SelectInput value={v.kind} options={[{ value: 'NLC', label: 'My Shippers (NLC)' }, { value: 'LC', label: 'Levotrade Shippers (LC)' }]} onChange={(x: string) => setV({ ...v, kind: x, shipper: '' })} /></L.Field></div>
        <div className="ca-field" id="f-shipper"><L.Field label="Select Shipper" required error={e('shipper')}><L.SelectInput value={v.shipper} disabled={!v.kind} placeholder={v.kind ? 'Select' : 'Select the shipper type first'} options={opts} onChange={(x: string) => setV({ ...v, shipper: x })} /></L.Field></div>
        <div className="ca-field" id="f-date"><L.Field label="Date" required error={e('date')}><L.DatePicker value={v.date} onChange={(x: string) => setV({ ...v, date: x || '' })} /></L.Field></div>
        <div className="ca-field" id="f-type"><L.Field label="Type" required error={e('type')}><L.SelectInput value={v.type} options={[{ value: 'expense', label: 'Additional Expense' }, { value: 'discount', label: 'Discount' }]} onChange={(x: string) => setV({ ...v, type: x })} /></L.Field></div>
        <div className="ca-field" id="f-head"><L.Field label="Account Head" required error={e('head')}><L.TextInput value={v.head} placeholder="e.g. BL Surrender Charges" onChange={(x: string) => setV({ ...v, head: x })} /></L.Field></div>
        <div className="ca-field" id="f-amount"><L.Field label="Amount (PKR)" required error={e('amount')}><L.AmountInput prefix="PKR" value={v.amount} onChange={(x: number | null) => setV({ ...v, amount: x === null ? null : Math.max(0, x) })} /></L.Field></div>
        <div className="ca-field ca-field--span2" id="f-remarks"><L.Field label="Remarks" qualifier="(optional)" hint="Order references here are for information only; they don’t link the entry to an order."><L.TextArea value={v.remarks} rows={2} onChange={(x: string) => setV({ ...v, remarks: x })} /></L.Field></div>
      </div>
    </ModalForm>
  );
}
