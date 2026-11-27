export const CURRENT_USER = { name: 'Ahmad Mukhtar', role: 'Admin', email: 'ahmad@oceangate.pk' };
export const DEMO_PASSWORD = 'demo1234';
export const ORG = { name: 'Ocean Gate', short: 'Ocean Gate' };

export const PK_CITIES = [
  'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Hyderabad', 'Peshawar', 'Quetta',
  'Sialkot', 'Gujranwala', 'Sukkur', 'Gwadar', 'Bahawalpur', 'Sargodha', 'Larkana', 'Mardan', 'Abbottabad',
];

export const COMMODITY_CATEGORIES = [
  'Seafood', 'Vegetables & Fruits', 'Rice', 'Crops', 'Pink Salt', 'Leather', 'Dairy Products', 'Ethanol', 'Guar Gum', 'Other',
];

export const VESSEL_TYPES = ['Bulk Carrier', 'Tanker', 'Containerize', 'Ro-Ro'] as const;
export const CARRIER_TYPES = ['20ft', '40ft'] as const;

/** Modules LevoAdmin has assigned to this Clearance Agent (UA-09). Roles can only use these. */
export const ASSIGNED_MODULES: { id: string; label: string; group: string }[] = [
  { id: 'orders', label: 'Orders', group: 'Operations' },
  { id: 'shippers', label: 'Shippers', group: 'Master Data' },
  { id: 'commodities', label: 'Commodities', group: 'Master Data' },
  { id: 'pickup', label: 'Container Pickup Locations', group: 'Master Data' },
  { id: 'lines', label: 'Shipping Line & Vessel', group: 'Master Data' },
  { id: 'carriers', label: 'Carrier Management', group: 'Master Data' },
  { id: 'billing', label: 'Order Billings', group: 'Finance' },
  { id: 'settlement', label: 'Settlement Management', group: 'Finance' },
  { id: 'reports', label: 'System Reports', group: 'Reports' },
  { id: 'users', label: 'Users', group: 'Administration' },
  { id: 'roles', label: 'Roles', group: 'Administration' },
  { id: 'utility', label: 'System Utility', group: 'Administration' },
];
export const PERMS = ['view', 'add', 'edit', 'list'] as const;
