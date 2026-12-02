import { useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { L, toast } from '../ds';
import { NAV, activeIdFor, pathFor, P } from './nav';
import { mutate, resetDemoData, signOut, useDb } from '../store/db';
import { CURRENT_USER } from '../store/constants';
import { dayLabel } from '../lib/format';
import { ConfirmDialog } from '../engine/Confirm';

function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  const d = Math.floor(s / 86400);
  return d === 1 ? 'Yesterday' : d + ' days ago';
}

export function Shell({ width = 'full', children }: { width?: 'full' | 'detail' | 'form'; children: ReactNode }) {
  const nav = useNavigate();
  const loc = useLocation();
  const db = useDb();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('ca-sidebar') === '1');
  const [notifOpen, setNotifOpen] = useState(false);
  const [q, setQ] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const withNew = (label: string, isNew?: boolean) => (isNew ? <span className="ca-label-new ca-nav-new" title={`${label} · New feature (not in the original Levotrade system)`}><span className="ca-nav-new__text">{label}</span><span className="ca-new ca-new--sm">New</span></span> : label);
  const sections = useMemo(() => NAV.map((s) => ({ id: s.id, label: s.label, items: s.items.map((i) => ({ id: i.id, label: withNew(i.label, i.isNew), icon: i.icon, children: i.children?.map((c) => ({ id: c.id, label: withNew(c.label, c.isNew) })) })) })), []); // eslint-disable-line react-hooks/exhaustive-deps
  const activeId = activeIdFor(loc.pathname);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return undefined;
    const m = (s: string) => s.toLowerCase().includes(term);
    const groups = [
      { label: 'Orders', items: db.orders.filter((o) => m(o.orderId) || (o.booking ? m(o.booking.bookingNo) : false) || o.containers.some((c) => m(c.containerNo))).map((o) => ({ id: o.id, title: o.orderId, subtitle: (o.booking?.bookingNo ? 'Booking ' + o.booking.bookingNo + ' · ' : '') + o.destinationPort, icon: 'inventory_2', href: `/orders/${o.id}` })) },
      { label: 'Invoices', items: db.billings.flatMap((b) => b.invoices.filter((i) => m(i.number)).map((i) => ({ id: i.number, title: i.number, subtitle: (db.orders.find((o) => o.id === b.orderId)?.orderId || '') + (i.status === 'replaced' ? ' · Replaced' : ''), icon: 'receipt_long', href: `/order-billings/${b.orderId}?tab=invoices` }))) },
      { label: 'Settlements', items: [
        ...db.payments.filter((p) => m(p.receiptNo) || m(p.reference)).map((p) => ({ id: p.id, title: p.receiptNo, subtitle: `Received · PKR ${p.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}${p.reference ? ' · ' + p.reference : ''}`, icon: 'payments', href: `/settlement-management/settlements/${p.id}/edit` })),
        ...(db.carrierPayments || []).filter((p) => m(p.receiptNo) || m(p.reference)).map((p) => ({ id: p.id, title: p.receiptNo, subtitle: `Paid to ${db.companies.find((c) => c.id === p.companyId)?.name || 'carrier'} · PKR ${p.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, icon: 'local_shipping', href: `/settlement-management/settlements/${p.id}/edit` })),
        ...(db.adjustments || []).filter((a) => m(a.entryId) || m(a.head)).map((a) => ({ id: a.id, title: a.entryId, subtitle: `${a.type === 'expense' ? 'Additional expense' : 'Discount'} · ${a.head}`, icon: 'account_balance', href: '/settlement-management/additional-entries' })),
      ] },
      { label: 'Shippers', items: db.shippers.filter((s) => m(s.name) || m(s.code) || m(s.shipperId)).map((s) => ({ id: s.id, title: s.name, subtitle: s.shipperId, icon: 'groups', href: `${P.shippers}/${s.id}` })) },
      { label: 'Commodities', items: db.commodities.filter((c) => m(c.name) || m(c.hsCode)).map((c) => ({ id: c.id, title: c.name, subtitle: c.hsCode || c.category, icon: 'package_2', href: `${P.commodities}/${c.id}` })) },
      { label: 'Container Pickup Locations', items: db.yards.filter((y) => m(y.title) || m(y.code) || m(y.yardId)).map((y) => ({ id: y.id, title: y.title, subtitle: y.yardId, icon: 'warehouse', href: `${P.pickup}/${y.id}` })) },
      { label: 'Shipping Line & Vessel', items: [
        ...db.lines.filter((l) => m(l.name) || m(l.lineId)).map((l) => ({ id: l.id, title: l.name, subtitle: l.lineId, icon: 'directions_boat', href: `${P.lines}/${l.id}` })),
        ...db.vessels.filter((v) => m(v.name)).map((v) => ({ id: v.id, title: v.name, subtitle: 'Vessel · ' + (db.lines.find((l) => l.id === v.lineId)?.name || ''), icon: 'directions_boat', href: `${P.lines}/${v.lineId}?tab=vessels` })),
      ] },
      { label: 'Carrier Management', items: [
        ...db.companies.filter((c) => m(c.name) || m(c.focalPerson)).map((c) => ({ id: c.id, title: c.name, subtitle: 'Trucking company', icon: 'local_shipping', href: `${P.carriers}/${c.id}` })),
        ...db.carriers.filter((c) => m(c.registration)).map((c) => ({ id: c.id, title: c.registration, subtitle: 'Carrier · ' + (db.companies.find((x) => x.id === c.companyId)?.name || ''), icon: 'local_shipping', href: `${P.carriers}/${c.companyId}?tab=carriers` })),
        ...db.drivers.filter((d) => m(d.name) || m(d.cnic)).map((d) => ({ id: d.id, title: d.name, subtitle: 'Driver · ' + (db.companies.find((x) => x.id === d.companyId)?.name || ''), icon: 'person', href: `${P.carriers}/${d.companyId}?tab=drivers` })),
      ] },
      { label: 'Users', items: db.users.filter((u) => m(u.fullName) || m(u.email)).map((u) => ({ id: u.id, title: u.fullName, subtitle: u.email, icon: 'person', href: `${P.users}/${u.id}` })) },
    ].filter((g) => g.items.length).map((g) => ({ ...g, items: g.items.slice(0, 5) }));
    return groups;
  }, [q, db]);

  const unread = db.notifications.filter((n) => n.unread).length;
  const notifItems = db.notifications.map((n) => ({ id: n.id, group: dayLabel(n.at), module: n.module, icon: n.icon, message: n.message, time: timeAgo(n.at), moduleLabel: n.moduleLabel, unread: n.unread }));
  const setRead = (ids: string[] | 'all', unreadVal = false) => mutate((d) => { d.notifications = d.notifications.map((n) => (ids === 'all' || ids.includes(n.id) ? { ...n, unread: unreadVal } : n)); });

  const quickCreate = {
    groups: [
      { label: 'Operations', items: [
        { id: '/orders/new', label: 'Add Order', module: 'clients', icon: 'inventory_2' },
        { id: '/order-billings', label: 'Bill an Order', module: 'billing', icon: 'request_quote' },
        { id: '/settlement-management/settlements/new', label: 'Add Settlement', module: 'billing', icon: 'account_balance' },
      ] },
      { label: 'Master Data', items: [
        { id: `${P.shippers}/new`, label: 'Add Shipper', module: 'masterdata', icon: 'groups' },
        { id: `${P.commodities}/new`, label: 'Add Commodity', module: 'masterdata', icon: 'package_2' },
        { id: `${P.pickup}/new`, label: 'Add Yard', module: 'masterdata', icon: 'warehouse' },
        { id: `${P.lines}/new`, label: 'Add Shipping Line', module: 'masterdata', icon: 'directions_boat' },
        { id: `${P.carriers}/new`, label: 'Add Trucking Company', module: 'masterdata', icon: 'local_shipping' },
      ] },
      { label: 'Administration', items: [
        { id: `${P.users}/new`, label: 'Add User', module: 'access', icon: 'person_add' },
        { id: `${P.roles}/new`, label: 'Add Role', module: 'access', icon: 'key' },
      ] },
    ],
    onSelect: (item: { id: string }) => nav(item.id),
  };

  const userMenu = (
    <L.Popover align="end" width={260} ariaLabel="Account" trigger={<L.UserMenu name={CURRENT_USER.name} role={CURRENT_USER.role} />}>
      {(close: () => void) => (
        <div className="ca-usermenu">
          <div className="ca-usermenu__head">
            <L.Avatar name={CURRENT_USER.name} />
            <div>
              <div className="ca-usermenu__name">{CURRENT_USER.name}</div>
              <div className="ca-usermenu__mail">{CURRENT_USER.email}</div>
            </div>
          </div>
          <L.ActionMenu
            static
            label="Account"
            actions={[
              { id: 'profile', label: 'My Profile', icon: 'person' },
              { id: 'reset', label: 'Reset Demo Data', icon: 'restart_alt', description: 'Restore the seeded records' },
              { id: 'sep', separator: true },
              { id: 'signout', label: 'Sign Out', icon: 'logout' },
            ]}
            onSelect={(id: string) => {
              close();
              if (id === 'profile') nav(`${P.users}/us1`);
              if (id === 'reset') setConfirmReset(true);
              if (id === 'signout') { signOut(); nav('/login'); }
            }}
          />
        </div>
      )}
    </L.Popover>
  );

  return (
    <div className={'lt-app' + (collapsed ? ' is-collapsed' : '')}>
      <div className="lt-app__nav">
        <L.Sidebar
          sections={sections}
          activeId={activeId}
          collapsed={collapsed}
          onCollapsedChange={(c: boolean) => { setCollapsed(c); localStorage.setItem('ca-sidebar', c ? '1' : '0'); }}
          onSelect={(id: string) => { const p = pathFor(id); if (p) nav(p); }}
        />
      </div>
      <div className="lt-app__main">
        <L.TopBar
          search={{ placeholder: 'Search for anything', value: q, onChange: setQ, results, onSelect: (it: { href?: string }) => { if (it.href) { nav(it.href); setQ(''); } } }}
          workspace={{ role: 'clearance-agent', name: 'Clearance Agent' }}
          quickCreate={quickCreate}
          iconActions={[{ id: 'fs', icon: 'fullscreen', label: 'Full screen', onClick: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); } }]}
          notifications={{ count: unread, onClick: () => setNotifOpen(true) }}
          end={userMenu}
        />
        <main className={'lt-container ' + (width === 'form' ? 'lt-container--form' : width === 'detail' ? 'lt-container--detail lt-detail-page' : 'lt-container--full ca-list-page')}>
          {children}
        </main>
      </div>
      <L.NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        items={notifItems}
        onMarkAllRead={() => setRead('all')}
        onOpen={(it: { id: string }) => {
          const n = db.notifications.find((x) => x.id === it.id);
          setRead([it.id]);
          setNotifOpen(false);
          if (n?.href) nav(n.href);
        }}
        onItemAction={(action: string, it: { id: string; unread?: boolean }) => {
          if (action === 'toggle') setRead([it.id], !it.unread);
          if (action === 'open') { const n = db.notifications.find((x) => x.id === it.id); setRead([it.id]); setNotifOpen(false); if (n?.href) nav(n.href); }
        }}
      />
      <ConfirmDialog
        open={confirmReset}
        title="Reset demo data?"
        description="Every change you made in this browser is replaced by the seeded records. This can’t be undone."
        confirmLabel="Reset demo data"
        confirmIcon="restart_alt"
        tone="danger"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => { resetDemoData(); setConfirmReset(false); toast.success('Demo data reset', 'The seeded records are back.'); nav('/'); }}
      />
    </div>
  );
}
