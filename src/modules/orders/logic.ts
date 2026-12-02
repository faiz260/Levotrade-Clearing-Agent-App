import type { DB, Order, OrderContainer, ShipperKind, Stage } from '../../store/types';
import { DEFAULT_TERMINAL, STAGES, TERMINALS } from '../../store/orderRef';

export const ORDERS = '/orders';
export const shipperRef = (kind: ShipperKind, id: string) => `${kind.toLowerCase()}-${id}`;
export const parseRef = (ref: string): { kind: ShipperKind; id: string } | null => {
  const m = /^(nlc|lc)-(.+)$/.exec(ref || '');
  return m ? { kind: m[1].toUpperCase() as ShipperKind, id: m[2] } : null;
};

export interface ShipperView { kind: ShipperKind; id: string; code: string; name: string; city: string; email: string; address: string; status: string }
export function shipperView(db: DB, kind: ShipperKind, id: string): ShipperView | null {
  if (kind === 'NLC') {
    const s = db.shippers.find((x) => x.id === id);
    return s ? { kind, id, code: s.code, name: s.name, city: s.city, email: s.email, address: s.address, status: s.status } : null;
  }
  const s = db.lcShippers.find((x) => x.id === id);
  const p = db.lcProfiles?.[id];
  return s ? { kind, id, code: s.code, name: s.name, city: s.city, email: s.email, address: p?.address || s.city, status: 'active' } : null;
}
export const orderShipper = (db: DB, o: Order) => shipperView(db, o.shipperKind, o.shipperId);

/* ---------- Progress ---------- */
export const trackingDone = (o: Order) => o.containers.length > 0 && o.containers.every((c) => c.pickupDate && c.loadingDate && c.gateInDate);
export const gdAgentDone = (o: Order) => !!(o.gd && o.gd.gdNumber && o.gd.gdDate && o.gd.blNumber && o.gd.exportValue);
export const exporterDone = (o: Order) => !!(o.exporter && o.exporter.shared && o.containers.every((c) => o.exporter!.containers[c.containerNo]));

/* ---------- Dray-Off ---------- */
export type ContainerStatus = 'drayed' | 'gatein' | 'loaded' | 'picked' | 'awaiting';
export const containerStatus = (c: OrderContainer): ContainerStatus =>
  c.drayOff ? 'drayed' : c.gateInDate ? 'gatein' : c.loadingDate ? 'loaded' : c.pickupDate ? 'picked' : 'awaiting';
export const CONTAINER_STATUS: Record<ContainerStatus, { label: string; tone: string; status: string }> = {
  drayed: { label: 'Drayed Off', tone: 'warning', status: 'pending' },
  gatein: { label: 'Gate-In', tone: 'success', status: 'active' },
  loaded: { label: 'Loaded', tone: 'info', status: 'draft' },
  picked: { label: 'Picked Up', tone: 'info', status: 'draft' },
  awaiting: { label: 'Awaiting Pick Up', tone: 'neutral', status: 'draft' },
};
/** Every container in the booking has been drayed off. */
export const allDrayedOff = (o: Order) => o.containers.length > 0 && o.containers.every((c) => !!c.drayOff);

/** The step the order is waiting on next. */
export function stageOf(o: Order): Stage {
  if (!o.booking) return 'pending';
  if (!trackingDone(o)) return 'tracking';
  if (!o.vessel) return 'vessel';
  if (o.shipperKind === 'LC' && !(gdAgentDone(o) && exporterDone(o))) return 'gd';
  if (!o.billed) return 'invoice';
  return 'completed';
}
export const stageMeta = (s: Stage) => STAGES.find((x) => x.id === s)!;
export const stageBadge = (s: Stage) => {
  const m = stageMeta(s);
  return { status: s === 'pending' ? 'pending' : s === 'completed' ? 'active' : 'draft', label: m.label, tone: m.tone };
};

/** Order status (pill) vs. order state (the step it is on). */
export const STATES: { id: Stage; label: string }[] = [
  { id: 'pending', label: 'Booking Info' }, { id: 'tracking', label: 'Tracking' }, { id: 'vessel', label: 'Vessel' }, { id: 'gd', label: 'GD' }, { id: 'invoice', label: 'Order Billing' },
];
export const statesFor = (kind: ShipperKind) => STATES.filter((s) => kind === 'LC' || s.id !== 'gd');
export const orderStatusBadge = (o: Order) =>
  o.status === 'inactive' ? { status: 'inactive' } : stageOf(o) === 'completed' ? { status: 'active', label: 'Completed', tone: 'success' } : { status: 'pending', label: 'Pending' };
export const orderStatusKey = (o: Order) => (o.status === 'inactive' ? 'inactive' : stageOf(o) === 'completed' ? 'completed' : 'pending');

export type StepId = 'booking' | 'tracking' | 'vessel' | 'gd';
export const STEP_LABEL: Record<StepId, string> = { booking: 'Booking Info', tracking: 'Tracking Info', vessel: 'Vessel Info', gd: 'GD Info' };
export const STEP_PATH: Record<StepId, string> = { booking: 'booking', tracking: 'tracking', vessel: 'vessel', gd: 'gd-info' };

/** Whether a step can be opened, and why not. */
export function stepState(o: Order, step: StepId): { ok: boolean; reason?: string; done: boolean } {
  const done = step === 'booking' ? !!o.booking : step === 'tracking' ? trackingDone(o) : step === 'vessel' ? !!o.vessel : gdAgentDone(o);
  if (o.status === 'inactive') return { ok: false, reason: 'Activate the order first', done };
  if (step !== 'booking' && !o.booking) return { ok: false, reason: 'Add booking info first', done };
  return { ok: true, done };
}
export function nextStep(o: Order): StepId | null {
  const s = stageOf(o);
  return s === 'pending' ? 'booking' : s === 'tracking' ? 'tracking' : s === 'vessel' ? 'vessel' : s === 'gd' ? 'gd' : null;
}
export const docsReason = (o: Order) => (o.booking ? undefined : 'Add booking info first');

/** Orders with required documents still missing (summary card). */
export function documentsPending(o: Order): boolean {
  if (o.status === 'inactive' || !o.booking) return false;
  const st = stageOf(o);
  if (st === 'completed') return false;
  if (o.shipperKind === 'LC') return !o.documents.some((d) => d.type === 'Bill of Lading') && (st === 'gd' || st === 'invoice');
  return !o.documents.some((d) => !d.fromExporter);
}

/* ---------- Lookups ---------- */
export function loadingLocationName(db: DB, o: Order, id: string): string {
  if (o.shipperKind === 'NLC') return db.premises.find((p) => p.id === id)?.title || '';
  return db.lcProfiles?.[o.shipperId]?.warehouses.find((w) => w.id === id)?.title || '';
}
export function loadingOptions(db: DB, kind: ShipperKind, shipperId: string, keep?: string[]) {
  if (kind === 'NLC') return db.premises.filter((p) => p.shipperId === shipperId && (p.status === 'active' || keep?.includes(p.id))).map((p) => ({ value: p.id, label: `${p.title} · ${p.city}` }));
  return (db.lcProfiles?.[shipperId]?.warehouses || []).map((w) => ({ value: w.id, label: `${w.title} · ${w.city}` }));
}
export function terminalFor(db: DB, o: Order, c: OrderContainer): string {
  const yard = db.yards.find((y) => y.id === c.yardId);
  if (yard && TERMINALS[yard.code]) return yard.code;
  return DEFAULT_TERMINAL[o.vessel?.port || 'KPT'];
}

export function nextOrderId(db: DB, code: string, createdAt: Date): { orderId: string; seq: number } {
  const seq = (db.counters.orderSeq?.[code] || 0) + 1;
  const ddmm = String(createdAt.getDate()).padStart(2, '0') + String(createdAt.getMonth() + 1).padStart(2, '0');
  return { orderId: `OD-${code}-${ddmm}-${String(seq).padStart(6, '0')}`, seq };
}

export const kg = (n?: number | null) => (n || n === 0 ? `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg` : '—');
export const usd = (n?: number | null) => (n || n === 0 ? `USD ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—');
