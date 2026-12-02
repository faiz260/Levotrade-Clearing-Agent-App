export type Status = 'active' | 'inactive';

export interface Base {
  id: string;
  status: Status;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface TruckingCompany extends Base {
  name: string;
  focalPerson: string;
  contact: string;
  address: string;
  /** Owned by this Clearance Agent (shows an "Owned" tag). */
  owned?: boolean;
}
export type CarrierType = '20ft' | '40ft';
export interface Carrier extends Base {
  companyId: string;
  registration: string;
  types: CarrierType[];
}
export interface Driver extends Base {
  companyId: string;
  name: string;
  contact: string;
  cnic: string;
}

export interface Commodity extends Base {
  name: string;
  category: string;
  scientificName: string;
  hsCode: string;
  hsDescription: string;
  hazardous: 'yes' | 'no';
  remarks: string;
}

export interface Yard extends Base {
  yardId: string;
  title: string;
  code: string;
  country: string;
  city: string;
  address: string;
  focalPerson: string;
  contact: string;
  remarks: string;
}

export interface ShippingLine extends Base {
  lineId: string;
  name: string;
  focalPerson: string;
  contact: string;
  email: string;
  remarks: string;
}
export type VesselType = 'Bulk Carrier' | 'Tanker' | 'Containerize' | 'Ro-Ro';
export interface Vessel extends Base {
  lineId: string;
  name: string;
  type: VesselType;
}

export interface StoredFile {
  name: string;
  size: number;
  dataUrl?: string;
}

export interface Shipper extends Base {
  shipperId: string;
  code: string;
  name: string;
  businessType: string;
  ntn: string;
  strn: string;
  country: string;
  city: string;
  address: string;
  landline: string;
  email: string;
  focalPerson: string;
  focalMobile: string;
  signatoryName: string;
  signatoryCnic: string;
  logo?: StoredFile | null;
  letterhead?: StoredFile | null;
  signature?: StoredFile | null;
}
export interface Premises extends Base {
  shipperId: string;
  title: string;
  city: string;
  address: string;
}

/** LC shippers come from exporter workspaces (Associate Agent); seeded, read-only here. Used by Orders (chat 2). */
export interface LcShipper {
  id: string;
  code: string;
  name: string;
  city: string;
  email: string;
  ntn: string;
}

export type UserStatus = 'active' | 'inactive' | 'pending';
export interface User extends Omit<Base, 'status'> {
  status: UserStatus;
  fullName: string;
  email: string;
  phone: string;
  designation: string;
  cnic: string;
  roleId: string;
  joiningDate: string;
  employeeId: string;
  premises: string;
  signature?: StoredFile | null;
  /** Client Admin (set up by LevoAdmin): role locked, can't be deactivated here. */
  clientAdmin?: boolean;
  setupToken?: string;
  password?: string;
  setupSentAt?: string;
}

export type Perm = 'view' | 'add' | 'edit' | 'list';
export interface Role extends Omit<Base, 'status'> {
  name: string;
  description: string;
  permissions: Record<string, Perm[]>;
  system?: boolean;
}

export type ActivityAction = 'created' | 'updated' | 'enabled' | 'disabled' | 'status' | 'login' | 'email' | 'deleted';
export interface Activity {
  id: string;
  /** module key, e.g. 'carrier', 'commodity' */
  module: string;
  /** record this belongs to (top-level record: company, shipper, line, …) */
  recordId: string;
  action: ActivityAction;
  text: string;
  changes?: { field: string; from?: string; to?: string }[];
  user: string;
  at: string;
}

export interface Notification {
  id: string;
  module: 'clients' | 'billing' | 'config' | 'access' | 'masterdata' | 'success' | 'warning' | 'danger';
  icon: string;
  message: string;
  at: string;
  unread: boolean;
  href?: string;
  moduleLabel: string;
}

/* ---------- Orders (FR-03) ---------- */
export type ShipperKind = 'NLC' | 'LC';
export type Stage = 'pending' | 'tracking' | 'vessel' | 'gd' | 'invoice' | 'completed';
export interface OrderContainer {
  id: string;
  containerNo: string;
  yardId: string;
  /** Premises id (NLC) or exporter warehouse id (LC). */
  loadingLocation: string;
  companyId: string;
  driverId: string;
  carrierId: string;
  pickupDate?: string;
  loadingDate?: string;
  gateInDate?: string;
  /** Dray-Off: the container was taken out of the terminal after gate-in. */
  drayOff?: { at: string; by: string; reason: string } | null;
}
export interface Booking {
  bookingNo: string;
  lineId: string;
  bookingDate: string;
  cro?: StoredFile | null;
  /** Trucking company for all containers (Booking Info section one). */
  companyId?: string;
  savedAt: string;
}
export interface VesselInfo {
  vesselId: string;
  voyageNo: string;
  eta: string;
  /** YYYY-MM-DDTHH:mm */
  cutoff: string;
  port: 'MBQ' | 'KPT';
}
export interface GdInfo {
  gdNumber: string;
  gdDate: string;
  sdNumber: string;
  blNumber: string;
  exportValue: number | null;
  blDoc?: StoredFile | null;
}
/** Data the exporter shares from their workspace (LC only, simulated). */
export interface ExporterShare {
  shared: boolean;
  totalGross?: number;
  packages?: number;
  fi1?: string;
  fi2?: string;
  fi3?: string;
  containers: Record<string, { seal: string; gross: number; net: number; tare: number; temperature: string }>;
}
export interface OrderDoc {
  id: string;
  type: string;
  name: string;
  size: number;
  at: string;
  by: string;
  fromExporter?: boolean;
}
export interface Order extends Base {
  orderId: string;
  shipperKind: ShipperKind;
  shipperId: string;
  serviceTypes: string[];
  commodityCategory: string;
  commodityIds: string[];
  packaging: string;
  packagingType: string;
  containerCount: number;
  destinationCountry: string;
  destinationPort: string;
  orderDate: string;
  notes: string;
  booking?: Booking | null;
  containers: OrderContainer[];
  vessel?: VesselInfo | null;
  gd?: GdInfo | null;
  exporter?: ExporterShare | null;
  documents: OrderDoc[];
  /** Set by Order Billing (chat 3) once billing is submitted. */
  billed?: boolean;
}
export interface LcWarehouse { id: string; title: string; city: string; address: string }
export interface LcProfile { categories: string[]; warehouses: LcWarehouse[]; address: string; phone: string; signatory: string }

/* ---------- Order Billing (FR-09) & Settlement ---------- */
export type ServiceKey = 'ca' | 'ff';
export interface ChargeLine {
  id: string;
  /** Expense head name, or the label of an additional charge. */
  head: string;
  service: ServiceKey;
  /** PKR / USD money, or DAYS (Plugin Days: a count, not money). */
  currency: 'PKR' | 'USD' | 'DAYS';
  actualPaid: number | null;
  /** Same as paid: bill to shipper is locked to the actual paid. */
  same: boolean;
  billToShipper: number | null;
  /** Additional charge from Add Charges; its Expense Type decides the carrier cost. */
  additional?: boolean;
  expenseType?: 'carrier' | 'na';
}
export interface ServiceTax { serviceAmount: number | null; salesTax: number | null }
export type InvoiceKind = 'consolidated' | 'ca' | 'ff';
export interface InvoiceSnapshot {
  lines: ChargeLine[];
  tax: Record<ServiceKey, ServiceTax>;
  exchangeRate: number | null;
  rateDate: string;
}
export interface Invoice {
  number: string;
  kind: InvoiceKind;
  issuedAt: string;
  /** PKR total of this invoice (bill to shipper + sales tax). */
  amount: number;
  serviceAmount: number;
  salesTax: number;
  status: 'current' | 'replaced';
  replacedBy?: string;
  snapshot: InvoiceSnapshot;
}
export interface Billing {
  id: string;
  /** Order record id. */
  orderId: string;
  status: 'draft' | 'submitted';
  lines: ChargeLine[];
  tax: Record<ServiceKey, ServiceTax>;
  arrangement: 'consolidated' | 'separate';
  exchangeRate: number | null;
  rateDate: string;
  invoices: Invoice[];
  /** PKR posted to the shipper ledger for this order so far. */
  postedTotal: number;
  /** Carrier cost (actual paid) at the last submission. */
  postedCarrierCost: number;
  submittedAt?: string;
  updatedAt: string;
  updatedBy: string;
}
export interface LedgerEntry {
  id: string;
  shipperKind: ShipperKind;
  shipperId: string;
  /** Order record id; empty for advances. */
  orderId?: string;
  date: string;
  /** expense / discount: Dray Off entries at shipper level (no order). */
  kind: 'invoice' | 'adjustment' | 'payment' | 'expense' | 'discount';
  ref: string;
  description: string;
  debit: number;
  credit: number;
}
export interface Payment {
  id: string;
  receiptNo: string;
  shipperKind: ShipperKind;
  shipperId: string;
  date: string;
  amount: number;
  method: string;
  bank: string;
  reference: string;
  notes: string;
  allocations: { orderId: string; amount: number }[];
  /** How the payment was applied ("oldest", an order id, or "advance"); reused when the settlement is edited. */
  how?: string;
  attachment?: StoredFile | null;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  updatedBy?: string;
}

/* ---------- Settlement Management (FR-11) ---------- */
/** Payment to an outsourced Carrier Service Provider (Pay to Carrier Service Provider). */
export interface CarrierPayment {
  id: string;
  /** Settlement ID, same sequence as shipper receipts (STL-000001). */
  receiptNo: string;
  companyId: string;
  date: string;
  amount: number;
  method: string;
  bank: string;
  reference: string;
  notes: string;
  attachment?: StoredFile | null;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  updatedBy?: string;
}
/** Dray Off: additional expense (debit) or discount (credit) at shipper level. */
export interface AdditionalEntry {
  id: string;
  /** AE-RRRR-MMDD */
  entryId: string;
  shipperKind: ShipperKind;
  shipperId: string;
  date: string;
  type: 'expense' | 'discount';
  head: string;
  amount: number;
  remarks: string;
  createdAt: string;
  createdBy: string;
}
export interface ReminderSetting { enabled: boolean; interval: number; lastAuto?: string; failedKey?: string }
export interface ReminderLog {
  id: string;
  /** shipperRef: nlc-sh1 / lc-lc2 */
  shipper: string;
  to: string;
  at: string;
  type: 'automatic' | 'manual';
  sender: string;
  result: 'sent' | 'failed';
  amount: number;
  orders: number;
  note?: string;
}

export interface DB {
  version: number;
  companies: TruckingCompany[];
  carriers: Carrier[];
  drivers: Driver[];
  commodities: Commodity[];
  yards: Yard[];
  lines: ShippingLine[];
  vessels: Vessel[];
  shippers: Shipper[];
  premises: Premises[];
  lcShippers: LcShipper[];
  users: User[];
  roles: Role[];
  activity: Activity[];
  notifications: Notification[];
  orders: Order[];
  /** Exporter workspace data for LC shippers, keyed by LC shipper id (simulated). */
  lcProfiles: Record<string, LcProfile>;
  billings: Billing[];
  ledger: LedgerEntry[];
  payments: Payment[];
  carrierPayments: CarrierPayment[];
  adjustments: AdditionalEntry[];
  reminderSettings: Record<string, ReminderSetting>;
  reminders: ReminderLog[];
  counters: { shipperSeq: number; orderSeq: Record<string, number>; receiptSeq?: number };
  /** Extra collections later chats add (orders, billing…). */
  [extra: string]: unknown;
}

export type CollectionName =
  | 'companies' | 'carriers' | 'drivers' | 'commodities' | 'yards' | 'lines' | 'vessels'
  | 'shippers' | 'premises' | 'users' | 'roles' | 'orders';
