import { buildBilling } from './seedBilling';
import type { Activity, Base, DB, Notification, Perm, Role, Status, User } from './types';
import { ASSIGNED_MODULES } from './constants';
import { applySeedDray, buildOrders, LC_PROFILES } from './seedOrders';

/* Dummy data for the Ocean Gate Clearance Agent workspace. Dates sit in Oct–Nov 2026. */

const people = ['Ahmad Mukhtar', 'Sana Iqbal', 'Bilal Ahmed', 'Ayesha Khan'];
let seq = 0;
function at(day: number, hour = 10, min = 0, month = 11) {
  return new Date(2026, month - 1, day, hour, min).toISOString();
}
function base(id: string, day: number, status: Status = 'active', by = people[seq++ % people.length]): Base {
  const c = at(day, 9 + (seq % 8), (seq * 7) % 60);
  return { id, status, createdAt: c, createdBy: by, updatedAt: c, updatedBy: by };
}

export function buildSeed(): DB {
  seq = 0;
  const activity: Activity[] = [];
  const log = (module: string, recordId: string, text: string, b: Base, extra?: Partial<Activity>) =>
    activity.push({ id: 'a' + activity.length, module, recordId, action: 'created', text, user: b.createdBy, at: b.createdAt, ...extra });

  /* ---------- Carrier Management ---------- */
  const companies = [
    { name: 'Al-Madina Goods Transport', focalPerson: 'Haji Rafiq Ahmed', contact: '+923002145587', address: 'Plot 14, Truck Stand, Mauripur Road, Karachi', day: 2, owned: true },
    { name: 'Karachi Haulage Services', focalPerson: 'Imran Qureshi', contact: '+923212298740', address: 'Office 6, Shershah Industrial Area, Karachi', day: 4 },
    { name: 'Bilal Logistics', focalPerson: 'Bilal Hussain', contact: '+923334410921', address: 'Near Northern Bypass, Karachi', day: 6 },
    { name: 'Indus Freight Movers', focalPerson: 'Asif Mahmood', contact: '+923008876213', address: 'Bin Qasim Town, Port Qasim, Karachi', day: 9, owned: true },
    { name: 'Khyber Trucking Co.', focalPerson: 'Gul Zaman', contact: '+923459012384', address: '', day: 12 },
    { name: 'Sindh Container Carriers', focalPerson: 'Waqar Memon', contact: '+923013345670', address: 'SITE Area, Hyderabad', day: 15, status: 'inactive' as Status },
  ].map((c, i) => {
    const b = base('tc' + (i + 1), c.day, c.status || 'active');
    const rec = { ...b, name: c.name, focalPerson: c.focalPerson, contact: c.contact, address: c.address, owned: !!(c as { owned?: boolean }).owned };
    log('carrier', rec.id, `added trucking company ${c.name}`, b);
    if (rec.status === 'inactive') {
      rec.updatedAt = at(c.day + 5, 15, 12);
      activity.push({ id: 'a' + activity.length, module: 'carrier', recordId: rec.id, action: 'disabled', text: `deactivated ${c.name}`, user: 'Ahmad Mukhtar', at: rec.updatedAt, changes: [{ field: 'Status', from: 'Active', to: 'Inactive' }] });
    }
    return rec;
  });

  const carrierRows: [string, string, ('20ft' | '40ft')[], Status?][] = [
    ['tc1', 'JW-4521', ['20ft', '40ft']], ['tc1', 'TKA-778', ['40ft']], ['tc1', 'KLC-2190', ['20ft']],
    ['tc2', 'JU-3302', ['40ft']], ['tc2', 'TLE-915', ['20ft', '40ft']],
    ['tc3', 'KHK-6610', ['20ft']], ['tc3', 'JY-1044', ['40ft'], 'inactive'],
    ['tc4', 'TKB-2287', ['20ft', '40ft']], ['tc4', 'KLA-5521', ['40ft']],
    ['tc5', 'PSH-7730', ['20ft']],
    ['tc6', 'HDA-1180', ['40ft']],
  ];
  const carriers = carrierRows.map(([companyId, registration, types, st], i) => {
    const b = base('cr' + (i + 1), 3 + i, st || 'active');
    const co = companies.find((c) => c.id === companyId)!;
    log('carrier', companyId, `added carrier ${registration} to ${co.name}`, b);
    return { ...b, companyId, registration, types };
  });

  const driverRows: [string, string, string, string, Status?][] = [
    ['tc1', 'Muhammad Akram', '+923003321456', '42101-4587213-5'], ['tc1', 'Sher Ali Khan', '+923121187634', '42201-7765412-3'],
    ['tc1', 'Ghulam Nabi', '+923452290871', '41303-1123987-9'],
    ['tc2', 'Riaz Hussain', '+923335521908', '42101-9981234-1'], ['tc2', 'Nadeem Abbas', '+923017789234', '35202-6654321-7'],
    ['tc3', 'Zahid Mehmood', '+923218876109', '42301-2234561-3', 'inactive'],
    ['tc4', 'Abdul Sattar', '+923002219087', '42501-5512398-5'], ['tc4', 'Fazal Rehman', '+923469904512', '17301-8876123-1'],
    ['tc5', 'Noor Muhammad', '+923129988123', '17101-4459871-9'],
  ];
  const drivers = driverRows.map(([companyId, name, contact, cnic, st], i) => {
    const b = base('dr' + (i + 1), 4 + i, st || 'active');
    const co = companies.find((c) => c.id === companyId)!;
    log('carrier', companyId, `added driver ${name} to ${co.name}`, b);
    return { ...b, companyId, name, contact, cnic };
  });

  /* ---------- Commodities ---------- */
  const commodityRows: [string, string, string, string, string, 'yes' | 'no', string, Status?][] = [
    ['Frozen Vannamei Shrimp', 'Seafood', 'Litopenaeus vannamei', '0306.1700', 'Frozen shrimps and prawns', 'no', 'Block frozen, 6 x 2 kg cartons'],
    ['Frozen Ribbon Fish', 'Seafood', 'Trichiurus lepturus', '0303.8990', 'Other frozen fish, whole', 'no', ''],
    ['Frozen Squid', 'Seafood', 'Loligo duvauceli', '0307.4300', 'Cuttle fish and squid, frozen', 'no', ''],
    ['Basmati Rice Super Kernel', 'Rice', 'Oryza sativa', '1006.3010', 'Basmati rice, semi or wholly milled', 'no', 'Sortexed, 25 kg PP bags'],
    ['IRRI-6 Long Grain Rice', 'Rice', 'Oryza sativa', '1006.3090', 'Other semi or wholly milled rice', 'no', ''],
    ['Fresh Kinnow Mandarin', 'Vegetables & Fruits', 'Citrus reticulata', '0805.2100', 'Mandarins (including tangerines)', 'no', 'Reefer at +4 °C'],
    ['Fresh Mango Sindhri', 'Vegetables & Fruits', 'Mangifera indica', '0804.5020', 'Mangoes, fresh', 'no', ''],
    ['Red Onion', 'Vegetables & Fruits', 'Allium cepa', '0703.1010', 'Onions, fresh or chilled', 'no', ''],
    ['Himalayan Pink Salt (Rock)', 'Pink Salt', '', '2501.0090', 'Rock salt, other', 'no', ''],
    ['Finished Cow Leather', 'Leather', '', '4107.1200', 'Grain splits, whole hides', 'no', ''],
    ['Guar Gum Powder', 'Guar Gum', 'Cyamopsis tetragonoloba', '1302.3200', 'Mucilages and thickeners of guar seeds', 'no', ''],
    ['Denatured Ethanol', 'Ethanol', 'Ethyl alcohol', '2207.2000', 'Ethyl alcohol, denatured', 'yes', 'UN 1170, Class 3 flammable liquid'],
    ['Whole Milk Powder', 'Dairy Products', '', '0402.2100', 'Milk in powder, not sweetened, fat > 1.5%', 'no', ''],
    ['Sesame Seeds', 'Crops', 'Sesamum indicum', '1207.4000', 'Sesamum seeds', 'no', ''],
    ['Dried Fish Maws', 'Seafood', '', '0305.7100', 'Fish fins and maws, dried', 'no', 'No longer cleared', 'inactive'],
  ];
  const commodities = commodityRows.map(([name, category, scientificName, hsCode, hsDescription, hazardous, remarks, st], i) => {
    const b = base('cm' + (i + 1), 1 + i, st || 'active');
    log('commodity', b.id, `added commodity ${name}`, b);
    return { ...b, name, category, scientificName, hsCode, hsDescription, hazardous, remarks };
  });

  /* ---------- Container Pickup Locations (yards) ---------- */
  const yardRows: [string, string, string, string, string, string, string, Status?][] = [
    ['KICT Empty Container Yard', 'KICT', 'Karachi', 'Berth 26–30, East Wharf, Keamari, Karachi', 'Faisal Siddiqui', '+923002765431', 'Gate 2 for empties'],
    ['QICT Empty Depot', 'QICT', 'Karachi', 'Qasim International Container Terminal, Port Qasim, Karachi', 'Naveed Akhtar', '+923218812345', ''],
    ['PICT Empty Yard', 'PICT', 'Karachi', 'South Quay, Karachi Port, Karachi', 'Tariq Jamil', '+923331190876', ''],
    ['SAPT Container Yard', 'SAPT', 'Karachi', 'South Asia Pakistan Terminals, Keamari Groyne, Karachi', 'Hassan Raza', '+923008811223', 'Deep-water terminal'],
    ['Al-Hamd Container Yard', 'AHCY', 'Karachi', 'Plot 3, Mauripur Road, near Gulbai, Karachi', 'Shahid Iqbal', '+923452237788', ''],
    ['Lahore Dry Port Yard', 'LDPY', 'Lahore', 'Mughalpura Dry Port, Lahore', 'Kashif Butt', '+923214459087', 'Inland empties', 'inactive'],
  ];
  const ydIds = ['482913', '106274', '773051', '390126', '651448', '928315'];
  const yards = yardRows.map(([title, code, city, address, focalPerson, contact, remarks, st], i) => {
    const b = base('yd' + (i + 1), 2 + i * 2, st || 'active');
    log('pickup', b.id, `added yard ${title}`, b);
    return { ...b, yardId: `LVCA-${code}-${ydIds[i]}`, title, code, country: 'Pakistan', city, address, focalPerson, contact, remarks };
  });

  /* ---------- Shipping lines & vessels ---------- */
  const lineRows: [string, string, string, string, string, string, Status?][] = [
    ['Maersk Line', 'Omer Farooq', '+922135630001', 'bookings.pk@maersk.com', 'Main CRO desk at Maersk House, Clifton', '518204'],
    ['MSC Mediterranean Shipping Company', 'Rehan Siddiqui', '+922135147720', 'pk.export@msc.com', '', '730915'],
    ['CMA CGM', 'Saima Noor', '+922135296640', 'khi.bookings@cma-cgm.com', '', '264087'],
    ['Hapag-Lloyd', 'Junaid Alam', '+922135820450', 'pk.export@hlag.com', '', '901366'],
    ['COSCO Shipping Lines', 'Li Wei', '+922135293300', 'export@coscopk.com', '', '447512'],
    ['Ocean Network Express', 'Asma Hanif', '+922135166610', 'pk.cs@one-line.com', '', '118640'],
    ['Evergreen Line', 'Kamal Hyder', '+922135680911', 'khi@evergreen-line.com', 'Service suspended for PK routes', '659027', 'inactive'],
  ];
  const lines = lineRows.map(([name, focalPerson, contact, email, remarks, digits, st], i) => {
    const b = base('sl' + (i + 1), 1 + i * 2, st || 'active');
    log('lines', b.id, `added shipping line ${name}`, b);
    return { ...b, lineId: `LVCA-SLV-${digits}`, name, focalPerson, contact, email, remarks };
  });
  const vesselRows: [string, string, 'Bulk Carrier' | 'Tanker' | 'Containerize' | 'Ro-Ro', Status?][] = [
    ['sl1', 'Maersk Kensington', 'Containerize'], ['sl1', 'Maersk Seletar', 'Containerize'], ['sl1', 'Maersk Atlanta', 'Containerize', 'inactive'],
    ['sl2', 'MSC Aurora', 'Containerize'], ['sl2', 'MSC Rania', 'Containerize'], ['sl2', 'MSC Altair', 'Bulk Carrier'],
    ['sl3', 'CMA CGM Tage', 'Containerize'], ['sl3', 'CMA CGM Fidelio', 'Ro-Ro'],
    ['sl4', 'Al Nefud', 'Containerize'], ['sl4', 'Basle Express', 'Containerize'],
    ['sl5', 'COSCO Pakistan', 'Containerize'], ['sl5', 'Xin Yang Pu', 'Tanker'],
    ['sl6', 'ONE Harmony', 'Containerize'],
  ];
  const vessels = vesselRows.map(([lineId, name, type, st], i) => {
    const b = base('vs' + (i + 1), 3 + i, st || 'active');
    const line = lines.find((l) => l.id === lineId)!;
    log('lines', lineId, `added vessel ${name} to ${line.name}`, b);
    return { ...b, lineId, name, type };
  });

  /* ---------- Shippers (NLC) and premises ---------- */
  const shipperRows: [string, string, string, string, string, string, string, string, string, string, string, string, Status?][] = [
    ['MSF', 'Mehran Seafoods (Pvt) Ltd', '4210157-89', '3277876154321', 'Karachi', 'Plot C-14, West Wharf Road, Fish Harbour, Karachi', '+922132311450', 'accounts@mehranseafoods.pk', 'Adnan Mehran', '+923002231190', 'Shahzad Mehran', '42101-2233445-1'],
    ['ANR', 'Al-Noor Rice Mills', '3520298-19', '0300334455667', 'Lahore', '18-km Sheikhupura Road, Lahore', '+924237921100', 'export@alnoorrice.com', 'Usman Noor', '+923214456789', 'Haji Noor Ahmed', '35202-5566778-9'],
    ['PPS', 'Punjab Pink Salt Co.', '3740591-29', '', 'Rawalpindi', 'Khewra Road, Pind Dadan Khan, Jhelum', '+925144889900', 'info@punjabpinksalt.pk', 'Sadia Batool', '+923335566778', 'Malik Asghar', '37405-9988776-5'],
    ['KLW', 'Karachi Leather Works', '4230587-69', '3277876198765', 'Karachi', 'Sector 7-A, Korangi Industrial Area, Karachi', '+922135051122', 'ops@karachileather.com', 'Farhan Ali', '+923008877665', 'Ali Raza', '42301-4455667-3'],
    ['SFP', 'Sindh Fresh Produce', '4130476-39', '', 'Hyderabad', 'Near Sabzi Mandi, Latifabad Unit 9, Hyderabad', '+922238861234', 'sfp.exports@gmail.com', 'Kamran Shaikh', '+923013344556', 'Kamran Shaikh', '41304-7766554-7'],
    ['HGI', 'Hamza Guar Industries', '3610294-59', '0311223344556', 'Bahawalpur', 'Industrial Estate, Bahawalpur', '+926292884455', 'hamzaguar@outlook.com', 'Hamza Rauf', '+923456677889', 'Abdul Rauf', '31202-3344556-1', 'inactive'],
  ];
  const shippers = shipperRows.map((r, i) => {
    const [code, name, ntn, strn, city, address, landline, email, focalPerson, focalMobile, signatoryName, signatoryCnic, st] = r;
    const b = base('sh' + (i + 1), 1 + i * 3, st || 'active');
    log('shippers', b.id, `added shipper ${name}`, b);
    return {
      ...b, shipperId: `LVCA-${code}-${String(i + 1).padStart(6, '0')}`, code, name, businessType: 'Exporter', ntn, strn, country: 'Pakistan',
      city, address, landline, email, focalPerson, focalMobile, signatoryName, signatoryCnic,
      logo: null, letterhead: null, signature: null,
    };
  });
  const premisesRows: [string, string, string, string][] = [
    ['sh1', 'Fish Harbour Processing Plant', 'Karachi', 'Plot C-14, West Wharf Road, Fish Harbour, Karachi'],
    ['sh1', 'Korangi Cold Store', 'Karachi', 'Plot 22, Sector 23, Korangi Industrial Area, Karachi'],
    ['sh1', 'Gwadar Receiving Centre', 'Gwadar', 'Fish Harbour Road, Gwadar'],
    ['sh2', 'Sheikhupura Road Mill', 'Lahore', '18-km Sheikhupura Road, Lahore'],
    ['sh2', 'Karachi Warehouse', 'Karachi', 'Shed 4, Port Qasim Industrial Zone, Karachi'],
    ['sh3', 'Khewra Processing Unit', 'Sargodha', 'Khewra Road, Pind Dadan Khan'],
    ['sh4', 'Korangi Tannery', 'Karachi', 'Sector 7-A, Korangi Industrial Area, Karachi'],
    ['sh5', 'Latifabad Pack House', 'Hyderabad', 'Latifabad Unit 9, Hyderabad'],
  ];
  const premises = premisesRows.map(([shipperId, title, city, address], i) => {
    const b = base('pr' + (i + 1), 2 + i * 2);
    const sh = shippers.find((s) => s.id === shipperId)!;
    log('shippers', shipperId, `added premises ${title} to ${sh.name}`, b);
    return { ...b, shipperId, title, city, address };
  });

  const lcShippers = [
    { id: 'lc1', code: 'OCF', name: 'Ocean Foods', city: 'Karachi', email: 'exports@oceanfoods.pk', ntn: '4210088-39' },
    { id: 'lc2', code: 'MJS', name: 'Mujahid Seafoods', city: 'Karachi', email: 'info@mujahidseafoods.com', ntn: '4210311-99' },
    { id: 'lc3', code: 'EFE', name: 'Eastern Fisheries Exports', city: 'Karachi', email: 'ops@easternfisheries.pk', ntn: '4220145-79' },
    { id: 'lc4', code: 'ALH', name: 'Al-Hilal Exports', city: 'Faisalabad', email: 'export@alhilal.pk', ntn: '3310277-29' },
  ];

  /* ---------- Roles & users ---------- */
  const all = (): Record<string, Perm[]> => Object.fromEntries(ASSIGNED_MODULES.map((m) => [m.id, ['view', 'add', 'edit', 'list'] as Perm[]]));
  const md = ['shippers', 'commodities', 'pickup', 'lines', 'carriers'];
  const roleBase = (id: string, day: number) => { const b = base(id, day, 'active', 'Ahmad Mukhtar'); const { status: _s, ...rest } = b; return rest; };
  const roles: Role[] = [
    { ...roleBase('rl1', 1), name: 'Client Admin', description: 'Full access. Set up by LevoAdmin.', permissions: all(), system: true },
    { ...roleBase('rl2', 2), name: 'Operations Manager', description: 'Runs orders and keeps master data up to date.', permissions: { orders: ['view', 'add', 'edit', 'list'], ...Object.fromEntries(md.map((m) => [m, ['view', 'add', 'edit', 'list'] as Perm[]])), reports: ['view', 'list'] } },
    { ...roleBase('rl3', 3), name: 'Booking Officer', description: 'Creates orders and enters booking, tracking and vessel info.', permissions: { orders: ['view', 'add', 'edit', 'list'], ...Object.fromEntries(md.map((m) => [m, ['view', 'list'] as Perm[]])) } },
    { ...roleBase('rl4', 5), name: 'Accounts Officer', description: 'Order billing, invoices and shipper ledger.', permissions: { orders: ['view', 'list'], billing: ['view', 'add', 'edit', 'list'], settlement: ['view', 'add', 'edit', 'list'], shippers: ['view', 'list'], reports: ['view', 'list'] } },
    { ...roleBase('rl5', 8), name: 'Viewer', description: 'Read-only access to every module.', permissions: Object.fromEntries(ASSIGNED_MODULES.map((m) => [m.id, ['view', 'list'] as Perm[]])) },
  ];
  roles.forEach((r) => activity.push({ id: 'a' + activity.length, module: 'roles', recordId: r.id, action: 'created', text: `created role ${r.name}`, user: r.createdBy, at: r.createdAt }));

  const userBase = (id: string, day: number) => { const b = base(id, day, 'active', 'Ahmad Mukhtar'); const { status: _s, ...rest } = b; return rest; };
  const users: User[] = [
    { ...userBase('us1', 1), status: 'active', fullName: 'Ahmad Mukhtar', email: 'ahmad@oceangate.pk', phone: '+923002001122', designation: 'Managing Director', cnic: '42101-1234567-1', roleId: 'rl1', joiningDate: '2019-03-01', employeeId: 'OG-001', premises: 'Head Office, Karachi', clientAdmin: true, password: 'demo1234', createdBy: 'LevoAdmin', updatedBy: 'LevoAdmin' },
    { ...userBase('us2', 3), status: 'active', fullName: 'Sana Iqbal', email: 'sana.iqbal@oceangate.pk', phone: '+923212003344', designation: 'Operations Manager', cnic: '42201-2345678-2', roleId: 'rl2', joiningDate: '2021-07-12', employeeId: 'OG-014', premises: 'Head Office, Karachi', password: 'demo1234' },
    { ...userBase('us3', 5), status: 'active', fullName: 'Bilal Ahmed', email: 'bilal.ahmed@oceangate.pk', phone: '+923334005566', designation: 'Booking Officer', cnic: '42301-3456789-3', roleId: 'rl3', joiningDate: '2023-01-16', employeeId: 'OG-027', premises: 'Port Qasim Office', password: 'demo1234' },
    { ...userBase('us4', 7), status: 'active', fullName: 'Ayesha Khan', email: 'ayesha.khan@oceangate.pk', phone: '+923007008899', designation: 'Accounts Officer', cnic: '42101-4567890-4', roleId: 'rl4', joiningDate: '2022-05-02', employeeId: 'OG-021', premises: 'Head Office, Karachi', password: 'demo1234' },
    { ...userBase('us5', 24), status: 'pending', fullName: 'Usman Tariq', email: 'usman.tariq@oceangate.pk', phone: '+923451112233', designation: 'Documentation Assistant', cnic: '42501-5678901-5', roleId: 'rl3', joiningDate: '2026-11-23', employeeId: 'OG-041', premises: 'Port Qasim Office', setupToken: 'demo-usman', setupSentAt: at(24, 11, 5) },
    { ...userBase('us6', 9), status: 'inactive', fullName: 'Kamran Ali', email: 'kamran.ali@oceangate.pk', phone: '+923018889900', designation: 'Field Coordinator', cnic: '41303-6789012-6', roleId: 'rl5', joiningDate: '2020-09-14', employeeId: 'OG-009', premises: 'Head Office, Karachi', password: 'demo1234' },
  ];
  users.forEach((u) => activity.push({ id: 'a' + activity.length, module: 'users', recordId: u.id, action: 'created', text: `added user ${u.fullName}`, user: u.createdBy, at: u.createdAt }));
  activity.push({ id: 'a' + activity.length, module: 'users', recordId: 'us5', action: 'email', text: 'sent the password setup link to usman.tariq@oceangate.pk', user: 'Ahmad Mukhtar', at: at(24, 11, 5) });
  activity.push({ id: 'a' + activity.length, module: 'users', recordId: 'us6', action: 'disabled', text: 'deactivated Kamran Ali', user: 'Ahmad Mukhtar', at: at(18, 16, 40), changes: [{ field: 'Account Status', from: 'Active', to: 'Inactive' }] });

  const notifications: Notification[] = [
    { id: 'n1', module: 'masterdata', icon: 'warehouse', message: 'Sana Iqbal added yard SAPT Container Yard', at: at(26, 15, 20), unread: true, href: '/container-pickup-locations/yd4', moduleLabel: 'Container Pickup Locations' },
    { id: 'n2', module: 'access', icon: 'person_add', message: 'Usman Tariq hasn’t set a password yet', at: at(25, 10, 2), unread: true, href: '/users/us5', moduleLabel: 'Users' },
    { id: 'n3', module: 'masterdata', icon: 'directions_boat', message: 'Bilal Ahmed added vessel ONE Harmony to Ocean Network Express', at: at(22, 12, 45), unread: true, href: '/shipping-line-vessel/sl6', moduleLabel: 'Shipping Line & Vessel' },
    { id: 'n4', module: 'masterdata', icon: 'local_shipping', message: 'Sindh Container Carriers was deactivated', at: at(20, 15, 12), unread: false, href: '/carrier-management/tc6', moduleLabel: 'Carrier Management' },
  ];

  const built = buildOrders();
  const ord = { ...built, ...applySeedDray(built.orders, built.activity) };
  notifications.unshift(
    { id: 'n5', module: 'clients', icon: 'inventory_2', message: 'Mujahid Seafoods shared the Bill of Lading for OD-MJS-1911-000001', at: at(22, 12, 10), unread: true, href: '/orders/od1?tab=documents', moduleLabel: 'Orders' },
    { id: 'n6', module: 'warning', icon: 'hourglass_top', message: 'Al-Hilal Exports hasn’t shared weights for OD-ALH-1311-000010 yet', at: at(26, 9, 40), unread: true, href: '/orders/od4?tab=gd', moduleLabel: 'Orders' },
  );
  const bill = buildBilling(ord.orders);
  notifications.unshift(
    { id: 'n7', module: 'billing', icon: 'payments', message: 'Ayesha Khan recorded STL-000001 · PKR 40,000.00 from Mujahid Seafoods', at: at(26, 10, 5), unread: true, href: '/settlement-management/shipper-ledger/lc-lc2', moduleLabel: 'Shipper\'s Ledger' },
  );
  return {
    version: 7,
    companies, carriers, drivers, commodities, yards, lines, vessels, shippers, premises, lcShippers, users, roles,
    orders: ord.orders, lcProfiles: LC_PROFILES,
    billings: bill.billings, ledger: bill.ledger, payments: bill.payments,
    carrierPayments: bill.carrierPayments, adjustments: bill.adjustments, reminderSettings: bill.reminderSettings, reminders: bill.reminders,
    activity: [...bill.activity, ...ord.activity, ...activity], notifications, counters: { shipperSeq: shippers.length, orderSeq: ord.orderSeq, receiptSeq: bill.receiptSeq },
  };
}
