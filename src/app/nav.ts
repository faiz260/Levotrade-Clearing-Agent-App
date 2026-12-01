/* Ocean Gate (Clearance Agent) side menu. Menu label = page title = breadcrumb label. */
export interface NavLeafDef { id: string; label: string; path: string }
export interface NavItemDef { id: string; label: string; icon: string; path?: string; children?: NavLeafDef[] }
export interface NavSectionDef { id: string; label: string; items: NavItemDef[] }

export const SETTLE = '/settlement-management';
export const NAV: NavSectionDef[] = [
  { id: 'main', label: 'Main', items: [{ id: 'home', label: 'Home', icon: 'dashboard', path: '/' }] },
  {
    id: 'ops', label: 'Operations', items: [
      { id: 'orders', label: 'Orders', icon: 'assignment', path: '/orders' },
      { id: 'settlements', label: 'Settlements', icon: 'account_balance', path: `${SETTLE}/settlements` },
      { id: 'dray-off', label: 'Dray Off', icon: 'account_balance', path: `${SETTLE}/dray-off` },
      { id: 'shipper-ledger', label: 'Shipper\'s Ledger', icon: 'receipt_long', path: `${SETTLE}/shipper-ledger` },
      { id: 'carrier-ledger', label: 'Carrier Service Ledger', icon: 'local_shipping', path: `${SETTLE}/carrier-service-ledger` },
    ],
  },
  {
    id: 'md', label: 'Master Data', items: [
      { id: 'shippers', label: 'My Shippers', icon: 'groups', path: '/shippers' },
      { id: 'commodities', label: 'Commodities', icon: 'inventory_2', path: '/commodities' },
      { id: 'pickup', label: 'Container Pickup Locations', icon: 'location_on', path: '/container-pickup-locations' },
      { id: 'lines', label: 'Shipping Line & Vessel', icon: 'directions_boat', path: '/shipping-line-vessel' },
      { id: 'carriers', label: 'Carrier Management', icon: 'local_shipping', path: '/carrier-management' },
    ],
  },
  { id: 'fin', label: 'Finance', items: [{ id: 'billing', label: 'Order Billings', icon: 'receipt_long', path: '/order-billings' }] },
  {
    id: 'rep', label: 'Reports', items: [
      { id: 'reports', label: 'System Reports', icon: 'bar_chart', children: [
        { id: 'report-orders', label: 'Order Report', path: '/system-reports/order-report' },
        { id: 'report-carrier', label: 'Carrier Service Report', path: '/system-reports/carrier-service-report' },
        { id: 'report-lines', label: 'Shipping Line Report', path: '/system-reports/shipping-line-report' },
      ] },
    ],
  },
  {
    id: 'adm', label: 'Admin & Reports', items: [
      { id: 'usermgmt', label: 'User Management', icon: 'manage_accounts', children: [
        { id: 'users', label: 'Users', path: '/user-management/users' },
        { id: 'roles', label: 'Roles', path: '/user-management/roles' },
      ] },
      { id: 'utility', label: 'System Utility', icon: 'settings', children: [
        { id: 'activity-log', label: 'Activity Log', path: '/system-utility/activity-log' },
        { id: 'workspace-settings', label: 'Workspace Settings', path: '/system-utility/workspace-settings' },
      ] },
    ],
  },
];

const flat: { id: string; path: string }[] = [];
NAV.forEach((s) => s.items.forEach((i) => {
  if (i.path) flat.push({ id: i.id, path: i.path });
  (i.children || []).forEach((c) => flat.push({ id: c.id, path: c.path }));
}));

export function pathFor(id: string): string | undefined {
  return flat.find((f) => f.id === id)?.path;
}

/** Longest matching menu path wins. */
export function activeIdFor(pathname: string): string {
  let best = { id: 'home', len: 0 };
  for (const f of flat) {
    if (f.path === '/') continue;
    if ((pathname === f.path || pathname.startsWith(f.path + '/')) && f.path.length > best.len) best = { id: f.id, len: f.path.length };
  }
  return best.id;
}

/** Module paths used across the app. */
export const P = {
  home: '/',
  carriers: '/carrier-management',
  commodities: '/commodities',
  pickup: '/container-pickup-locations',
  lines: '/shipping-line-vessel',
  shippers: '/shippers',
  users: '/user-management/users',
  roles: '/user-management/roles',
};
