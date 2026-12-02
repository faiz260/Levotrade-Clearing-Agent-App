import { useEffect, useState } from 'react';
import { L, toast } from '../../ds';
import { getDb, mutate } from '../../store/db';
import type { Order } from '../../store/types';
import { CURRENT_USER } from '../../store/constants';
import { addActivity } from '../../engine/records';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { CONTAINER_STATUS, containerStatus } from './logic';

/** Dray Off a set of containers: records who, when and why, and logs it to the order's activity. */
export function drayOff(orderId: string, containerIds: string[], reason: string) {
  const o = getDb().orders.find((x) => x.id === orderId)!;
  const now = new Date().toISOString();
  const ids = containerIds.filter((id) => { const c = o.containers.find((x) => x.id === id); return c && containerStatus(c) === 'gatein'; });
  if (!ids.length) return [];
  const nos = o.containers.filter((c) => ids.includes(c.id)).map((c) => c.containerNo);
  mutate((db) => {
    db.orders = db.orders.map((x) => (x.id === orderId
      ? { ...x, containers: x.containers.map((c) => (ids.includes(c.id) ? { ...c, drayOff: { at: now, by: CURRENT_USER.name, reason } } : c)), updatedAt: now, updatedBy: CURRENT_USER.name }
      : x));
  });
  const all = getDb().orders.find((x) => x.id === orderId)!.containers.every((c) => c.drayOff);
  addActivity({
    module: 'orders', recordId: orderId, action: 'updated',
    text: `drayed off ${nos.length === 1 ? 'container' : `${nos.length} containers`} ${nos.join(', ')}${all ? ' · all containers in the booking are now Drayed Off' : ''}`,
    changes: [{ field: 'Reason', to: reason }, ...nos.map((n) => ({ field: n, from: 'Gate-In', to: 'Drayed Off' }))],
  });
  return nos;
}

/** Dray Off tab: the booking's containers with their current status. Only gated-in containers can be selected. */
export function DrayOffTab({ order, selected, onSelect }: { order: Order; selected: string[]; onSelect: (ids: string[]) => void }) {
  const rows = order.containers.map((c, i) => ({ id: c.id, n: i + 1, no: c.containerNo || `Container ${i + 1}`, status: containerStatus(c), gateIn: c.gateInDate || '', dray: c.drayOff || null }));
  type Row = (typeof rows)[number];
  const eligible = rows.filter((r) => r.status === 'gatein').map((r) => r.id);
  const allOn = eligible.length > 0 && eligible.every((id) => selected.includes(id));
  const someOn = !allOn && eligible.some((id) => selected.includes(id));
  const toggle = (id: string) => onSelect(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <L.DataTableCard selectable={false} pageSize={10} rows={rows} searchPlaceholder="Search container no." className="ca-dray-table"
      columns={[
        {
          id: 'sel', width: 52, locked: true,
          label: <L.Checkbox ariaLabel="Select all containers" checked={allOn} indeterminate={someOn} disabled={!eligible.length} onChange={() => onSelect(allOn ? [] : eligible)} />,
          render: (r: Row) => <L.Checkbox ariaLabel={`Select ${r.no}`} checked={selected.includes(r.id)} disabled={r.status !== 'gatein'} onChange={() => toggle(r.id)} />,
        },
        { id: 'no', label: 'Container No.', priority: 'high', minWidth: 180, render: (r: Row) => <span className="type-table-cell ca-strong">{r.no}</span> },
        { id: 'status', label: 'Status', priority: 'high', width: 170, render: (r: Row) => { const m = CONTAINER_STATUS[r.status]; return <L.StatusBadge status={m.status} tone={m.tone} label={m.label} />; } },
        { id: 'gateIn', label: 'Gate-In Date', priority: 'medium', width: 150, render: (r: Row) => (r.gateIn ? <span className="type-table-cell">{fmtDate(r.gateIn)}</span> : <span className="ca-muted">-</span>) },
        { id: 'dray', label: 'Drayed Off On', priority: 'medium', width: 210, render: (r: Row) => (r.dray ? <span className="type-table-cell">{fmtDateTime(r.dray.at)} · {r.dray.by}</span> : <span className="ca-muted">-</span>) },
        { id: 'reason', label: 'Reason', priority: 'low', minWidth: 220, render: (r: Row) => (r.dray ? <span className="type-table-cell">{r.dray.reason}</span> : r.status !== 'gatein' && r.status !== 'drayed' ? <span className="ca-muted">Available after gate-in</span> : <span className="ca-muted">-</span>) },
      ]}
      empty={<L.EmptyState icon="local_shipping" title="No containers yet" description="Containers from the booking appear here." />}
    />
  );
}

/** Confirmation popup: the selected containers and a required reason. */
export function DrayOffDialog({ order, ids, open, onClose, onDone }: { order: Order; ids: string[]; open: boolean; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setReason(''); setTried(false); } }, [open]);
  const sel = order.containers.filter((c) => ids.includes(c.id));
  const err = tried && !reason.trim() ? 'Enter the reason for the dray off' : '';
  const confirm = () => {
    setTried(true);
    if (!reason.trim()) { document.querySelector<HTMLElement>('#f-drayReason textarea')?.focus(); return; }
    setSaving(true);
    setTimeout(() => {
      const nos = drayOff(order.id, ids, reason.trim());
      setSaving(false);
      onDone();
      toast.success(nos.length === 1 ? 'Container drayed off' : `${nos.length} containers drayed off`, nos.join(', '));
    }, 500);
  };
  return (
    <L.Modal open={open} size="md" dirty={!!reason.trim() && !saving} title="Dray Off Containers" description={`${order.orderId} · ${sel.length} container${sel.length === 1 ? '' : 's'} selected`} onClose={onClose}
      footer={[
        <L.Button key="c" variant="ghost" label="Cancel" disabled={saving} onClick={onClose} />,
        <L.Button key="ok" variant="primary" icon="local_shipping" label="Confirm Dray Off" loading={saving} onClick={confirm} />,
      ]}>
      <div className="ca-dray-sel">
        <div className="ca-dray-sel__label">Selected containers</div>
        <L.TagList items={sel.map((c) => ({ label: c.containerNo }))} max={12} />
      </div>
      <div className="ca-field" id="f-drayReason">
        <L.Field label="Reason for Dray Off" required error={err}>
          <L.TextArea value={reason} rows={3} placeholder="e.g. Shipment held by the shipper; containers moved back to the warehouse" onChange={(x: string) => setReason(x)} />
        </L.Field>
      </div>
      <p className="ca-muted ca-dray-note">The containers’ status changes to Drayed Off. This is recorded in the order’s activity.</p>
    </L.Modal>
  );
}
