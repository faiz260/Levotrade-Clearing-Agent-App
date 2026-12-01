import { useNavigate } from 'react-router-dom';
import { L } from '../ds';
import { Shell } from '../app/Shell';
import { useDb } from '../store/db';
import { NAV } from '../app/nav';
import { CURRENT_USER } from '../store/constants';

const DESCRIPTIONS: Record<string, string> = {
  orders: 'Orders by shipper and their progress',
  shippers: 'My Shipper (NLC) profiles and premises',
  commodities: 'Goods catalogue with HS codes',
  pickup: 'Empty container yards',
  lines: 'Shipping lines and their vessels',
  carriers: 'Trucking companies, carriers and drivers',
  billing: 'Charges and invoices per order',
  settlements: 'Receipts from shippers, payments to carriers',
  'dray-off': 'Additional expenses and discounts',
  'shipper-ledger': 'Receivables, Master Invoice and reminders',
  'carrier-ledger': 'Payables and advances per carrier',
  users: 'People in this workspace',
  roles: 'Permissions per module',
  'activity-log': 'Everything that changed',
};
const MODULE_TONE: Record<string, string> = { ops: 'clients', md: 'masterdata', fin: 'billing', rep: 'config', adm: 'access' };

export function HomePage() {
  const db = useDb();
  const nav = useNavigate();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const sections = NAV.filter((s) => s.id !== 'main' && s.id !== 'rep').map((s) => ({
    id: s.id,
    title: s.label,
    modules: s.items.flatMap((i) => (i.children ? i.children.map((c) => ({ id: c.id, title: c.label, icon: i.icon, href: c.path, module: MODULE_TONE[s.id] })) : [{ id: i.id, title: i.label, icon: i.icon, href: i.path, module: MODULE_TONE[s.id] }]))
      .map((m) => ({ ...m, description: DESCRIPTIONS[m.id] })),
  }));
  return (
    <Shell>
      <L.WelcomeBanner
        title={`${greet}, ${CURRENT_USER.name.split(' ')[0]}`}
        subtitle="Ocean Gate · Clearance Agent workspace"
        widgets={[
          { id: 'sh', value: db.shippers.filter((s) => s.status === 'active').length, label: 'Active shippers' },
          { id: 'tc', value: db.companies.filter((s) => s.status === 'active').length, label: 'Trucking companies' },
        ]}
      />
      <L.QuickAccess sections={sections} onOpen={(m: { href?: string }) => m.href && nav(m.href)} />
    </Shell>
  );
}
