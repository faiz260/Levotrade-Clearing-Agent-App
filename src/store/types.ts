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
  counters: { shipperSeq: number };
  /** Extra collections later chats add (orders, billing…). */
  [extra: string]: unknown;
}

export type CollectionName =
  | 'companies' | 'carriers' | 'drivers' | 'commodities' | 'yards' | 'lines' | 'vessels'
  | 'shippers' | 'premises' | 'users' | 'roles';
