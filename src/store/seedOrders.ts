import type { Activity, ExporterShare, LcProfile, Order, OrderContainer, OrderDoc, Status } from './types';

/* Seeded orders, Oct–Nov 2026. Stages come from the data (see modules/orders/logic.ts). */

export const LC_PROFILES: Record<string, LcProfile> = {
  lc1: { categories: ['Seafood', 'Vegetables & Fruits'], address: 'Plot 31, Sector 7-A, Korangi Industrial Area, Karachi', phone: '+92 21 3505 7788', signatory: 'Faisal Rehman',
    warehouses: [{ id: 'wh-ocf1', title: 'Ocean Foods Plant, Korangi', city: 'Karachi', address: 'Plot 31, Sector 7-A, Korangi Industrial Area, Karachi' }] },
  lc2: { categories: ['Seafood'], address: 'D-22, West Wharf Road, Fish Harbour, Karachi', phone: '+92 21 3231 4410', signatory: 'Mujahid Hussain',
    warehouses: [
      { id: 'wh-mjs1', title: 'Mujahid Seafoods Processing, Fish Harbour', city: 'Karachi', address: 'D-22, West Wharf Road, Fish Harbour, Karachi' },
      { id: 'wh-mjs2', title: 'MJS Cold Store, Port Qasim', city: 'Karachi', address: 'Plot 9, Eastern Industrial Zone, Port Qasim, Karachi' },
    ] },
  lc3: { categories: ['Seafood'], address: 'Plot 4, West Wharf Industrial Area, Karachi', phone: '+92 21 3231 9901', signatory: 'Imtiaz Khan',
    warehouses: [{ id: 'wh-efe1', title: 'Eastern Fisheries Plant, West Wharf', city: 'Karachi', address: 'Plot 4, West Wharf Industrial Area, Karachi' }] },
  lc4: { categories: ['Rice', 'Crops'], address: '7-km Sheikhupura Road, Faisalabad', phone: '+92 41 878 2200', signatory: 'Hilal Ahmed',
    warehouses: [
      { id: 'wh-alh1', title: 'Al-Hilal Warehouse, Faisalabad', city: 'Faisalabad', address: '7-km Sheikhupura Road, Faisalabad' },
      { id: 'wh-alh2', title: 'Al-Hilal Port Store, Karachi', city: 'Karachi', address: 'Shed 12, KPT Container Yard, Keamari, Karachi' },
    ] },
};

const iso = (m: number, d: number, h = 10, min = 0) => new Date(2026, m - 1, d, h, min).toISOString();
const day = (m: number, d: number) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const add = (date: string, n: number) => { const x = new Date(date + 'T00:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

/** Simulated exporter share for an LC order: weights and seals per container. */
export function exporterShareFor(containerNos: string[], seed = 1, packagesPer = 1800): ExporterShare {
  const containers: ExporterShare['containers'] = {};
  let total = 0;
  containerNos.forEach((no, i) => {
    const net = 24000 + ((seed * 977 + i * 1311) % 3200);
    const tare = no.startsWith('M') || no.startsWith('C') ? 4800 : 4650;
    const gross = net + 900 + ((seed + i) % 5) * 40;
    total += gross;
    containers[no] = { seal: `SL${(784210 + seed * 37 + i * 11).toString()}`, gross, net, tare, temperature: '-18 °C' };
  });
  return { shared: true, totalGross: total, packages: packagesPer * containerNos.length, fi1: `FI-${2026}-${(4400 + seed).toString()}`, fi2: seed % 2 ? `FI-${2026}-${(5100 + seed).toString()}` : '', fi3: '', containers };
}

type C = [no: string, yard: string, loc: string, co: string, dr: string, cr: string];
function containers(rows: C[], start?: string, tracked = true): OrderContainer[] {
  return rows.map((r, i) => ({
    id: `oc-${r[0]}`, containerNo: r[0], yardId: r[1], loadingLocation: r[2], companyId: r[3], driverId: r[4], carrierId: r[5],
    ...(start && tracked ? { pickupDate: add(start, i % 2), loadingDate: add(start, 1 + (i % 2)), gateInDate: add(start, 2 + (i % 2)) } : {}),
  }));
}
const doc = (id: string, type: string, name: string, size: number, at: string, by: string, fromExporter = false): OrderDoc => ({ id, type, name, size, at, by, fromExporter });

interface Spec {
  id: string; orderId: string; kind: 'NLC' | 'LC'; shipperId: string; services: string[]; category: string; commodities?: string[];
  packaging: [string, string]; dest: [string, string]; date: [number, number]; notes?: string; by: string; status?: Status;
  booking?: { no: string; line: string; date: [number, number]; cro?: boolean };
  ctr?: C[]; count?: number; trackFrom?: [number, number];
  vessel?: { id: string; voyage: string; eta: [number, number]; cutoff: [number, number, number]; port: 'MBQ' | 'KPT' };
  gd?: { no: string; date: [number, number]; sd: string; bl: string; value: number };
  exporter?: 'shared' | 'missing'; docs?: OrderDoc[]; billed?: boolean;
}

const SPECS: Spec[] = [
  // ---------- LC ----------
  {
    id: 'od1', orderId: 'OD-MJS-1911-000001', kind: 'LC', shipperId: 'lc2', services: ['Clearance Agent', 'Freight Forwarding'], category: 'Seafood',
    packaging: ['Cartons', 'Master carton'], dest: ['China', 'Shanghai'], date: [11, 19], by: 'Bilal Ahmed', notes: 'Reefer at -18 °C. Exporter wants the BL by email.',
    booking: { no: 'MAEU263180544', line: 'sl1', date: [11, 19], cro: true },
    ctr: [['MSKU7012345', 'yd2', 'wh-mjs2', 'tc1', 'dr1', 'cr1'], ['MNBU3304128', 'yd2', 'wh-mjs2', 'tc1', 'dr2', 'cr2']], trackFrom: [11, 20],
    vessel: { id: 'vs1', voyage: '247E', eta: [12, 6], cutoff: [11, 23, 18], port: 'MBQ' },
    gd: { no: 'KPAF-EX-118204', date: [11, 22], sd: 'SD-77120', bl: 'MAEU263180544', value: 128400 }, exporter: 'shared',
  },
  {
    id: 'od2', orderId: 'OD-EFE-2610-000009', kind: 'LC', shipperId: 'lc3', services: ['Clearance Agent', 'Freight Forwarding'], category: 'Seafood',
    packaging: ['Cartons', 'Master carton'], dest: ['Vietnam', 'Ho Chi Minh City'], date: [10, 26], by: 'Sana Iqbal',
    booking: { no: 'CMAU8841207', line: 'sl3', date: [10, 26], cro: true },
    ctr: [['CMAU5521870', 'yd1', 'wh-efe1', 'tc2', 'dr4', 'cr4'], ['CMAU5521886', 'yd1', 'wh-efe1', 'tc2', 'dr5', 'cr5'], ['TGHU9087213', 'yd4', 'wh-efe1', 'tc4', 'dr7', 'cr8']], trackFrom: [10, 27],
    vessel: { id: 'vs7', voyage: '0QJ8ME', eta: [11, 14], cutoff: [10, 30, 16], port: 'KPT' },
    gd: { no: 'KAPW-EX-097731', date: [10, 29], sd: 'SD-74415', bl: 'CMAU8841207', value: 186250 }, exporter: 'shared',
  },
  {
    id: 'od3', orderId: 'OD-OCF-2211-000004', kind: 'LC', shipperId: 'lc1', services: ['Clearance Agent'], category: 'Seafood',
    packaging: ['Cartons', 'Thermocol box'], dest: ['Thailand', 'Laem Chabang'], date: [11, 22], by: 'Bilal Ahmed',
    booking: { no: 'MEDU9017734', line: 'sl2', date: [11, 22], cro: true },
    ctr: [['MSCU6620915', 'yd2', 'wh-ocf1', 'tc4', 'dr8', 'cr9'], ['MSCU6620931', 'yd2', 'wh-ocf1', 'tc4', 'dr7', 'cr8']], trackFrom: [11, 23],
    vessel: { id: 'vs4', voyage: 'FL648A', eta: [12, 9], cutoff: [11, 27, 12], port: 'MBQ' }, exporter: 'shared',
  },
  {
    id: 'od4', orderId: 'OD-ALH-1311-000010', kind: 'LC', shipperId: 'lc4', services: ['Clearance Agent', 'Freight Forwarding'], category: 'Rice',
    packaging: ['Bags', 'PP woven bag 25 kg'], dest: ['Saudi Arabia', 'Jeddah'], date: [11, 13], by: 'Sana Iqbal', notes: 'Exporter still has to share weights and FI numbers.',
    booking: { no: 'HLCUKHI2611034', line: 'sl4', date: [11, 13] },
    ctr: [['HLXU2210457', 'yd3', 'wh-alh2', 'tc2', 'dr4', 'cr4']], trackFrom: [11, 15],
    vessel: { id: 'vs9', voyage: '612W', eta: [11, 30], cutoff: [11, 19, 20], port: 'KPT' },
    gd: { no: 'KAPW-EX-113870', date: [11, 18], sd: 'SD-76802', bl: 'HLCUKHI2611034', value: 54600 }, exporter: 'missing',
  },
  {
    id: 'od5', orderId: 'OD-OCF-2511-000005', kind: 'LC', shipperId: 'lc1', services: ['Clearance Agent'], category: 'Vegetables & Fruits',
    packaging: ['Cartons', 'Master carton'], dest: ['Malaysia', 'Port Klang'], date: [11, 25], by: 'Bilal Ahmed', count: 1,
  },
  {
    id: 'od6', orderId: 'OD-MJS-2611-000002', kind: 'LC', shipperId: 'lc2', services: ['Clearance Agent', 'Freight Forwarding'], category: 'Seafood',
    packaging: ['Cartons', 'Master carton'], dest: ['China', 'Ningbo'], date: [11, 26], by: 'Sana Iqbal',
    booking: { no: 'MAEU263190812', line: 'sl1', date: [11, 26], cro: true },
    ctr: [['MRKU4471920', 'yd2', 'wh-mjs1', 'tc1', 'dr3', 'cr3']], exporter: 'shared',
  },
  // ---------- NLC ----------
  {
    id: 'od7', orderId: 'OD-MSF-0511-000003', kind: 'NLC', shipperId: 'sh1', services: ['Clearance Agent', 'Freight Forwarding'], category: 'Seafood', commodities: ['cm1', 'cm3'],
    packaging: ['Cartons', 'Master carton'], dest: ['United Arab Emirates', 'Jebel Ali'], date: [11, 5], by: 'Bilal Ahmed',
    booking: { no: 'ONEYKHIB77120', line: 'sl6', date: [11, 5], cro: true },
    ctr: [['ONEU1182044', 'yd1', 'pr1', 'tc1', 'dr1', 'cr1'], ['ONEU1182050', 'yd1', 'pr2', 'tc1', 'dr2', 'cr2']], trackFrom: [11, 6],
    vessel: { id: 'vs13', voyage: '031W', eta: [11, 16], cutoff: [11, 9, 14], port: 'KPT' },
    docs: [doc('d71', 'Commercial Invoice', 'CI-MSF-0511.pdf', 182400, iso(11, 8, 11, 20), 'Bilal Ahmed'), doc('d72', 'Packing List', 'PL-MSF-0511.pdf', 96512, iso(11, 8, 11, 22), 'Bilal Ahmed')],
  },
  {
    id: 'od8', orderId: 'OD-MSF-2011-000004', kind: 'NLC', shipperId: 'sh1', services: ['Clearance Agent'], category: 'Seafood', commodities: ['cm2'],
    packaging: ['Cartons', 'Master carton'], dest: ['Sri Lanka', 'Colombo'], date: [11, 20], by: 'Bilal Ahmed',
    booking: { no: 'COSU6290045', line: 'sl5', date: [11, 20] },
    ctr: [['CSNU8810294', 'yd5', 'pr1', 'tc3', 'dr6', 'cr6']], trackFrom: [11, 21],
  },
  {
    id: 'od9', orderId: 'OD-ANR-1811-000002', kind: 'NLC', shipperId: 'sh2', services: ['Clearance Agent', 'Freight Forwarding'], category: 'Rice', commodities: ['cm4'],
    packaging: ['Bags', 'PP woven bag 25 kg'], dest: ['Saudi Arabia', 'Dammam'], date: [11, 18], by: 'Sana Iqbal',
    booking: { no: 'MEDU9002281', line: 'sl2', date: [11, 18], cro: true },
    ctr: [['MEDU7730118', 'yd3', 'pr5', 'tc2', 'dr4', 'cr4'], ['MEDU7730124', 'yd3', 'pr5', 'tc2', 'dr5', 'cr5'], ['MEDU7730130', 'yd3', 'pr5', 'tc4', 'dr7', 'cr8'], ['MEDU7730146', 'yd3', 'pr5', 'tc4', 'dr8', 'cr9']],
  },
  {
    id: 'od10', orderId: 'OD-ANR-2611-000003', kind: 'NLC', shipperId: 'sh2', services: ['Clearance Agent'], category: 'Rice', commodities: ['cm4', 'cm5'],
    packaging: ['Bags', 'PP woven bag 50 kg'], dest: ['Oman', 'Sohar'], date: [11, 26], by: 'Bilal Ahmed', count: 2,
  },
  {
    id: 'od11', orderId: 'OD-PPS-1511-000001', kind: 'NLC', shipperId: 'sh3', services: ['Clearance Agent', 'Freight Forwarding'], category: 'Pink Salt', commodities: ['cm9'],
    packaging: ['Pallets', 'Wooden pallet'], dest: ['United States', 'New York'], date: [11, 15], by: 'Sana Iqbal',
    booking: { no: 'HLCUKHI2611098', line: 'sl4', date: [11, 15], cro: true },
    ctr: [['HLBU1904471', 'yd4', 'pr6', 'tc5', 'dr9', 'cr10']], trackFrom: [11, 16],
    vessel: { id: 'vs10', voyage: '044E', eta: [12, 18], cutoff: [11, 20, 18], port: 'KPT' },
    docs: [doc('d111', 'Commercial Invoice', 'CI-PPS-1511.pdf', 154112, iso(11, 19, 15, 5), 'Sana Iqbal')],
  },
  {
    id: 'od12', orderId: 'OD-KLW-2411-000001', kind: 'NLC', shipperId: 'sh4', services: ['Freight Forwarding'], category: 'Leather', commodities: ['cm10'],
    packaging: ['Pallets', 'Wooden pallet'], dest: ['Italy', 'Genoa'], date: [11, 24], by: 'Ayesha Khan', count: 1,
  },
  {
    id: 'od13', orderId: 'OD-SFP-1011-000002', kind: 'NLC', shipperId: 'sh5', services: ['Clearance Agent'], category: 'Vegetables & Fruits', commodities: ['cm6'],
    packaging: ['Cartons', 'Master carton'], dest: ['United Kingdom', 'Felixstowe'], date: [11, 10], by: 'Bilal Ahmed',
    booking: { no: 'MAEU263144180', line: 'sl1', date: [11, 10], cro: true },
    ctr: [['MSKU7009914', 'yd1', 'pr8', 'tc4', 'dr7', 'cr8']], trackFrom: [11, 11],
    vessel: { id: 'vs2', voyage: '245W', eta: [12, 2], cutoff: [11, 14, 16], port: 'KPT' },
    docs: [doc('d131', 'Health / Phytosanitary Certificate', 'Phyto-SFP-1011.pdf', 88400, iso(11, 13, 10, 0), 'Bilal Ahmed')], billed: true,
  },
  {
    id: 'od14', orderId: 'OD-MSF-2810-000002', kind: 'NLC', shipperId: 'sh1', services: ['Clearance Agent'], category: 'Seafood', commodities: ['cm1'],
    packaging: ['Cartons', 'Master carton'], dest: ['China', 'Qingdao'], date: [10, 28], by: 'Bilal Ahmed', count: 1, status: 'inactive', notes: 'Buyer cancelled. Kept for records.',
  },
];

export function buildOrders(): { orders: Order[]; activity: Activity[]; orderSeq: Record<string, number> } {
  const activity: Activity[] = [];
  const orderSeq: Record<string, number> = {};
  const orders: Order[] = SPECS.map((s, idx) => {
    const created = iso(s.date[0], s.date[1], 9 + (idx % 6), (idx * 13) % 60);
    const code = s.orderId.split('-')[1];
    orderSeq[code] = Math.max(orderSeq[code] || 0, Number(s.orderId.slice(-6)));
    const ctrs = s.ctr ? containers(s.ctr, s.trackFrom ? day(...s.trackFrom) : undefined, !!s.trackFrom) : [];
    const lastAt = s.gd ? iso(s.gd.date[0], s.gd.date[1], 16) : s.vessel ? iso(s.vessel.cutoff[0], s.vessel.cutoff[1] - 1, 15) : s.booking ? iso(s.booking.date[0], s.booking.date[1], 14) : created;
    const exporterDocs: OrderDoc[] = s.kind === 'LC' && s.booking ? [
      doc(`${s.id}-x1`, 'Pre-Commercial Invoice', `PCI-${code}-${s.orderId.slice(7, 11)}.pdf`, 148210, created, 'Exporter', true),
      doc(`${s.id}-x2`, 'Financial Instrument', `FI-${code}-${s.orderId.slice(7, 11)}.pdf`, 210944, created, 'Exporter', true),
      ...(s.gd && s.exporter === 'shared' ? [doc(`${s.id}-x3`, 'Bill of Lading', `BL-${s.gd.bl}.pdf`, 301220, iso(s.gd.date[0], s.gd.date[1], 12), 'Exporter', true)] : []),
    ] : [];
    const order: Order = {
      id: s.id, status: s.status || 'active', createdAt: created, createdBy: s.by, updatedAt: lastAt, updatedBy: s.by,
      orderId: s.orderId, shipperKind: s.kind, shipperId: s.shipperId, serviceTypes: s.services, commodityCategory: s.category,
      commodityIds: s.kind === 'NLC' ? s.commodities || [] : [], packaging: s.packaging[0], packagingType: s.packaging[1],
      containerCount: s.ctr ? s.ctr.length : s.count || 1, destinationCountry: s.dest[0], destinationPort: s.dest[1], orderDate: day(...s.date), notes: s.notes || '',
      booking: s.booking ? { bookingNo: s.booking.no, lineId: s.booking.line, bookingDate: day(...s.booking.date), cro: s.booking.cro ? { name: `CRO-${s.booking.no}.pdf`, size: 118204 } : null, savedAt: iso(s.booking.date[0], s.booking.date[1], 14) } : null,
      containers: ctrs,
      vessel: s.vessel ? { vesselId: s.vessel.id, voyageNo: s.vessel.voyage, eta: day(...s.vessel.eta), cutoff: `${day(s.vessel.cutoff[0], s.vessel.cutoff[1])}T${String(s.vessel.cutoff[2]).padStart(2, '0')}:00`, port: s.vessel.port } : null,
      gd: s.gd ? { gdNumber: s.gd.no, gdDate: day(...s.gd.date), sdNumber: s.gd.sd, blNumber: s.gd.bl, exportValue: s.gd.value, blDoc: { name: `BL-${s.gd.bl}.pdf`, size: 301220 } } : null,
      exporter: s.kind === 'LC' ? (s.exporter === 'shared' && ctrs.length ? exporterShareFor(ctrs.map((c) => c.containerNo), idx + 3) : { shared: false, containers: {} }) : null,
      documents: [...exporterDocs, ...(s.docs || [])],
      billed: s.billed,
    };
    const push = (action: Activity['action'], text: string, at: string, user = s.by, changes?: Activity['changes']) => activity.push({ id: `oa-${s.id}-${activity.length}`, module: 'orders', recordId: s.id, action, text, user, at, changes });
    push('created', `created order ${s.orderId}`, created);
    if (s.booking) push('updated', `added booking info ${s.booking.no}${s.kind === 'LC' ? ' and shared it with the exporter' : ''}`, iso(s.booking.date[0], s.booking.date[1], 14), s.by, [{ field: 'Status', from: 'Pending', to: 'Tracking Info' }]);
    if (s.trackFrom) push('updated', 'added tracking info for every container', iso(s.trackFrom[0], s.trackFrom[1] + 2, 17), s.by, [{ field: 'Status', from: 'Tracking Info', to: 'Vessel Info' }]);
    if (s.vessel) push('updated', `added vessel info, voyage ${s.vessel.voyage}`, iso(s.vessel.cutoff[0], s.vessel.cutoff[1] - 1, 15), s.by, [{ field: 'Status', from: 'Vessel Info', to: s.kind === 'LC' ? 'GD Info' : 'Invoice Charges' }]);
    if (s.gd) push('updated', `added GD info ${s.gd.no}`, iso(s.gd.date[0], s.gd.date[1], 16), s.by, s.exporter === 'shared' ? [{ field: 'Status', from: 'GD Info', to: 'Invoice Charges' }] : undefined);
    if (s.status === 'inactive') push('disabled', `deactivated ${s.orderId}`, iso(s.date[0], s.date[1] + 3, 12), 'Ahmad Mukhtar', [{ field: 'Status', from: 'Active', to: 'Inactive' }]);
    return order;
  });
  return { orders, activity, orderSeq };
}

/** One seeded Dray Off case (FR-13-UC-08 sample): the second container of OD-MJS-1911-000001. */
export const SEED_DRAY = { orderId: 'od1', containerNo: 'MNBU3304128', at: '2026-11-27T05:30:00.000Z', by: 'Sana Iqbal', reason: 'Shipper held one container back for re-inspection; moved out of the terminal to the warehouse.' };
export function applySeedDray(orders: Order[], activity: Activity[]): { orders: Order[]; activity: Activity[] } {
  const o = orders.find((x) => x.id === SEED_DRAY.orderId);
  const c = o?.containers.find((x) => x.containerNo === SEED_DRAY.containerNo);
  if (!o || !c || !c.gateInDate || c.drayOff) return { orders, activity };
  return {
    orders: orders.map((x) => (x.id === o.id ? { ...x, containers: x.containers.map((y) => (y.id === c.id ? { ...y, drayOff: { at: SEED_DRAY.at, by: SEED_DRAY.by, reason: SEED_DRAY.reason } } : y)) } : x)),
    activity: [...activity, { id: 'oa-dray-seed', module: 'orders', recordId: o.id, action: 'updated', text: `drayed off container ${c.containerNo}`, user: SEED_DRAY.by, at: SEED_DRAY.at, changes: [{ field: 'Reason', to: SEED_DRAY.reason }, { field: c.containerNo, from: 'Gate-In', to: 'Drayed Off' }] }],
  };
}
