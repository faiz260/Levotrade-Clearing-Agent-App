import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { L } from './ds';
import { isSignedIn } from './store/db';
import { LoginPage } from './pages/Login';
import { PasswordSetupPage } from './pages/PasswordSetup';
import { HomePage } from './pages/Home';
import { PlaceholderPage, ActivityLogPage } from './pages/Placeholders';
import { carrierRoutes } from './modules/carriers';
import { commodityRoutes } from './modules/commodities';
import { yardRoutes } from './modules/yards';
import { lineRoutes } from './modules/lines';
import { shipperRoutes } from './modules/shippers';
import { userRoutes } from './modules/users';
import { roleRoutes } from './modules/roles';

/** Same-origin <a href="/…"> clicks (DS breadcrumbs, back buttons, link cells) go through the router. */
function LinkInterceptor() {
  const nav = useNavigate();
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest('a');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const href = a.getAttribute('href');
      if (!href || !href.startsWith('/') || href.startsWith('//')) return;
      e.preventDefault();
      nav(href);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [nav]);
  return null;
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function Guard({ children }: { children: ReactNode }) {
  const loc = useLocation();
  if (!isSignedIn()) return <Navigate to={'/login?next=' + encodeURIComponent(loc.pathname + loc.search)} replace />;
  return <>{children}</>;
}

export default function App() {
  const routes = [...carrierRoutes, ...commodityRoutes, ...yardRoutes, ...lineRoutes, ...shipperRoutes, ...userRoutes, ...roleRoutes];
  return (
    <BrowserRouter>
      <LinkInterceptor />
      <ScrollTop />
      <L.Toaster />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup-password/:token" element={<PasswordSetupPage />} />
        <Route path="/" element={<Guard><HomePage /></Guard>} />
        {routes.map((r) => <Route key={r.path} path={r.path} element={<Guard>{r.element}</Guard>} />)}
        <Route path="/orders" element={<Guard><PlaceholderPage title="Orders" icon="inventory_2" text="Shipper Order Summary, Add Order and the order workflow arrive in the next build." /></Guard>} />
        <Route path="/order-billings" element={<Guard><PlaceholderPage title="Order Billings" icon="receipt_long" text="Order billing, sales and tax invoices arrive in a later build." /></Guard>} />
        <Route path="/settlement-management/shipper-ledger" element={<Guard><PlaceholderPage title="Shipper Ledger" parent="Settlement Management" icon="account_balance" text="The shipper ledger list and Master Invoice arrive in a later build." /></Guard>} />
        <Route path="/system-reports/order-report" element={<Guard><PlaceholderPage title="Order Report" parent="System Reports" icon="bar_chart" text="Reports are not part of this prototype yet." /></Guard>} />
        <Route path="/system-reports/carrier-service-report" element={<Guard><PlaceholderPage title="Carrier Service Report" parent="System Reports" icon="bar_chart" text="Reports are not part of this prototype yet." /></Guard>} />
        <Route path="/system-reports/shipping-line-report" element={<Guard><PlaceholderPage title="Shipping Line Report" parent="System Reports" icon="bar_chart" text="Reports are not part of this prototype yet." /></Guard>} />
        <Route path="/system-utility/activity-log" element={<Guard><ActivityLogPage /></Guard>} />
        <Route path="/system-utility/workspace-settings" element={<Guard><PlaceholderPage title="Workspace Settings" parent="System Utility" icon="settings" text="Workspace settings are not part of this prototype yet." /></Guard>} />
        <Route path="*" element={<Guard><PlaceholderPage title="Page not found" icon="search_off" text="This page doesn’t exist. Use the side menu to find what you need." /></Guard>} />
      </Routes>
    </BrowserRouter>
  );
}
