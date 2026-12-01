/* Reference data used by Orders. Packaging comes from LevoAdmin master data in the real system. */

export const SERVICE_TYPES = ['Clearance Agent', 'Freight Forwarding'];
export const SHIPPER_TYPES = [
  { value: 'NLC', label: 'My Shipper (NLC)' },
  { value: 'LC', label: 'Levotrade Shipper (LC)' },
];

export const PACKAGING: Record<string, string[]> = {
  Cartons: ['Master carton', 'Inner carton', 'Thermocol box'],
  Bags: ['PP woven bag 25 kg', 'PP woven bag 50 kg', 'Jute bag 50 kg'],
  Drums: ['Plastic drum 200 L', 'Steel drum 200 L'],
  Pallets: ['Wooden pallet', 'Plastic pallet'],
  'Bulk / Flexi': ['Flexi bag', 'Loose bulk'],
};

/** Destination countries and their ports (ISO 3166 alpha-2 for flags). */
export const DESTINATIONS: { country: string; code: string; ports: string[] }[] = [
  { country: 'China', code: 'cn', ports: ['Shanghai', 'Ningbo', 'Qingdao', 'Xiamen'] },
  { country: 'United Arab Emirates', code: 'ae', ports: ['Jebel Ali', 'Khalifa Port'] },
  { country: 'Saudi Arabia', code: 'sa', ports: ['Jeddah', 'Dammam'] },
  { country: 'Vietnam', code: 'vn', ports: ['Ho Chi Minh City', 'Hai Phong'] },
  { country: 'Thailand', code: 'th', ports: ['Laem Chabang', 'Bangkok'] },
  { country: 'Malaysia', code: 'my', ports: ['Port Klang', 'Penang'] },
  { country: 'Sri Lanka', code: 'lk', ports: ['Colombo'] },
  { country: 'Oman', code: 'om', ports: ['Sohar', 'Salalah'] },
  { country: 'United Kingdom', code: 'gb', ports: ['Felixstowe', 'Southampton', 'London Gateway'] },
  { country: 'Netherlands', code: 'nl', ports: ['Rotterdam'] },
  { country: 'Germany', code: 'de', ports: ['Hamburg', 'Bremerhaven'] },
  { country: 'Italy', code: 'it', ports: ['Genoa', 'La Spezia'] },
  { country: 'United States', code: 'us', ports: ['New York', 'Los Angeles', 'Houston'] },
];
export const countryCode = (c: string) => DESTINATIONS.find((d) => d.country === c)?.code;

export const PORTS_OF_DEPARTURE = [
  { value: 'MBQ', label: 'Muhammad Bin Qasim' },
  { value: 'KPT', label: 'Karachi Port Trust' },
];
export const portLabel = (v?: string) => PORTS_OF_DEPARTURE.find((p) => p.value === v)?.label || '';

/** Loading terminals for VGM grouping. Terminal yards map to themselves; other yards use the port's main terminal. */
export const TERMINALS: Record<string, { name: string; location: string; port: 'MBQ' | 'KPT' }> = {
  KICT: { name: 'Karachi International Container Terminal (KICT)', location: 'Karachi', port: 'KPT' },
  PICT: { name: 'Pakistan International Container Terminal (PICT)', location: 'Karachi', port: 'KPT' },
  SAPT: { name: 'South Asia Pakistan Terminals (SAPT)', location: 'Karachi', port: 'KPT' },
  QICT: { name: 'Qasim International Container Terminal (QICT)', location: 'Port Muhammad Bin Qasim, Karachi', port: 'MBQ' },
};
export const DEFAULT_TERMINAL: Record<'MBQ' | 'KPT', string> = { MBQ: 'QICT', KPT: 'KICT' };

export const DOCUMENT_TYPES = [
  'Pre-Commercial Invoice', 'Commercial Invoice', 'Packing List', 'Bill of Lading', 'Financial Instrument',
  'Certificate of Origin', 'Health / Phytosanitary Certificate', 'Booking Confirmation (CRO)', 'Other',
];

/** The Clearance Agent's own letterhead (Gate Pass header). */
export const CA_COMPANY = {
  name: 'Ocean Gate Clearing & Forwarding (Pvt) Ltd.',
  short: 'OCEAN GATE',
  logo: '/brand/ocean-gate-logo.png',
  stamp: '/brand/ocean-gate-stamp.png',
  address: 'Office 405, 4th Floor, Business Avenue, Shahrah-e-Faisal, Karachi',
  chal: 'CHAL-1187',
  str: '32-77-8761-543-21',
  ntn: '4223156-07',
  phone: '+92 21 3453 1180',
  email: 'ops@oceangate.pk',
};

export const STAGES: { id: 'pending' | 'tracking' | 'vessel' | 'gd' | 'invoice' | 'completed'; label: string; tone: 'warning' | 'info' | 'success' }[] = [
  { id: 'pending', label: 'Pending', tone: 'warning' },
  { id: 'tracking', label: 'Tracking Info', tone: 'info' },
  { id: 'vessel', label: 'Vessel Info', tone: 'info' },
  { id: 'gd', label: 'GD Info', tone: 'info' },
  { id: 'invoice', label: 'Invoice Charges', tone: 'info' },
  { id: 'completed', label: 'Completed', tone: 'success' },
];

export const CONTAINER_NO = /^[A-Z]{4}\d{7}$/;
