import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useSettings } from '../shared/hooks/useSettings.js';
import { useAuth } from '../shared/context/AuthContext.jsx';
import MaintenancePage from './MaintenancePage.jsx';
import BusyPage from './BusyPage.jsx';
import { getSettings } from '../shared/lib/siteStore.js';
import { PageSkeleton } from '../shared/components/ui/Feedback.jsx';
import TopProgress from '../shared/components/ui/TopProgress.jsx';
import AdminGuard from '../admin/components/AdminGuard.jsx';
import AdminShell from '../admin/components/AdminShell.jsx';
import Layout from '../storefront/components/layout/Layout.jsx';
import AccountPage from '../storefront/pages/AccountPage.jsx';
import DealsPage from '../storefront/pages/DealsPage.jsx';
import CartRedirect from '../storefront/pages/CartRedirect.jsx';
import CheckoutPage from '../storefront/pages/CheckoutPage.jsx';
import HomePage from '../storefront/pages/HomePage.jsx';
import LoginPage from '../storefront/pages/LoginPage.jsx';
import NotFoundPage from '../storefront/pages/NotFoundPage.jsx';
import OrderSuccessPage from '../storefront/pages/OrderSuccessPage.jsx';
import TrackOrderPage from '../storefront/pages/TrackOrderPage.jsx';
import ProductPage from '../storefront/pages/ProductPage.jsx';
import ShopPage from '../storefront/pages/ShopPage.jsx';
import SignupPage from '../storefront/pages/SignupPage.jsx';
import ContactPage from '../storefront/pages/ContactPage.jsx';
import SearchPage from '../storefront/pages/SearchPage.jsx';
import AdminAppearance from '../admin/pages/AdminAppearance.jsx';
import BranchApp from '../admin/pages/BranchApp.jsx';
import PosApp from '../admin/pages/PosApp.jsx';
import PharmacistApp from '../admin/pages/PharmacistApp.jsx';
import AdminReviews from '../admin/pages/AdminReviews.jsx';
import AdminInbox from '../admin/pages/AdminInbox.jsx';
import AdminRx from '../admin/pages/AdminRx.jsx';
import AdminReports from '../admin/pages/AdminReports.jsx';
import AdminPos from '../admin/pages/AdminPos.jsx';
import AdminFbr from '../admin/pages/AdminFbr.jsx';
import AdminTax from '../admin/pages/AdminTax.jsx';
import AdminAuthority from '../admin/pages/AdminAuthority.jsx';
import AdminCouriers from '../admin/pages/AdminCouriers.jsx';
import AdminPayments from '../admin/pages/AdminPayments.jsx';
import AdminActivity from '../admin/pages/AdminActivity.jsx';
import AdminPrices from '../admin/pages/AdminPrices.jsx';
import AdminLoyalty from '../admin/pages/AdminLoyalty.jsx';
import AdminSlots from '../admin/pages/AdminSlots.jsx';
import AdminWhatsapp from '../admin/pages/AdminWhatsapp.jsx';
import ImpersonationBar from '../shared/components/staff/ImpersonationBar.jsx';
import AdminImpersonate from '../admin/pages/AdminImpersonate.jsx';
import BookPage from '../storefront/pages/BookPage.jsx';
import AppointmentPage from '../storefront/pages/AppointmentPage.jsx';
import MyAppointmentsPage from '../storefront/pages/MyAppointmentsPage.jsx';
import AdminMenu from '../admin/pages/AdminMenu.jsx';
import AdminAppointments from '../admin/pages/AdminAppointments.jsx';
import AdminProviders from '../admin/pages/AdminProviders.jsx';
import AdminMarketing from '../admin/pages/AdminMarketing.jsx';
import AdminBranches from '../admin/pages/AdminBranches.jsx';
import AdminWarehouses from '../admin/pages/AdminWarehouses.jsx';
import AdminStock from '../admin/pages/AdminStock.jsx';
import WarehouseApp from '../admin/pages/WarehouseApp.jsx';
import AdminCategories from '../admin/pages/AdminCategories.jsx';
import AdminCustomerDetail from '../admin/pages/AdminCustomerDetail.jsx';
import AdminPromotions from '../admin/pages/AdminPromotions.jsx';
import AdminPromotionEdit from '../admin/pages/AdminPromotionEdit.jsx';
import AdminCustomers from '../admin/pages/AdminCustomers.jsx';
import AdminHome from '../admin/pages/AdminHome.jsx';
import AdminTeam from '../admin/pages/AdminTeam.jsx';
import AdminFilters from '../admin/pages/AdminFilters.jsx';
import AdminEmail from '../admin/pages/AdminEmail.jsx';
import AdminImport from '../admin/pages/AdminImport.jsx';
import AdminLogin from '../admin/pages/AdminLogin.jsx';
import { AdminForgotPassword, AdminResetPassword } from '../admin/pages/AdminPasswordPages.jsx';
import { ForgotPasswordPage, ResetPasswordPage } from '../storefront/pages/PasswordPages.jsx';
import AdminOrders from '../admin/pages/AdminOrders.jsx';
import AdminProductEdit from '../admin/pages/AdminProductEdit.jsx';
import AdminProducts from '../admin/pages/AdminProducts.jsx';
import AdminSettings from '../admin/pages/AdminSettings.jsx';

const AdminHelp = lazy(() => import('../admin/pages/AdminHelp.jsx'));
const AdminHelpArticle = lazy(() => import('../admin/pages/AdminHelpArticle.jsx'));

export default function App() {
  // Subscription over: shoppers get a friendly "back soon" page (the admin area stays reachable so the admin sees the real reason).
  const [maintenance, setMaintenance] = useState(!!getSettings().maintenance);
  // Daily visit limit reached: shoppers get a "come back tomorrow" page. Staff are never counted, so they never see it.
  const [busy, setBusy] = useState(null);
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const { appointmentsOnly } = useSettings();
  useEffect(() => {
    const on = (event) => setBusy({ retryAfter: event.detail?.retryAfter || 0 });
    window.addEventListener('moonloom:busy', on);
    return () => window.removeEventListener('moonloom:busy', on);
  }, []);
  useEffect(() => {
    const on = () => setMaintenance(true);
    window.addEventListener('moonloom:maintenance', on);
    return () => window.removeEventListener('moonloom:maintenance', on);
  }, []);
  if (user?.role === 'cashier' && pathname !== '/pos') return <Navigate to="/pos" replace />; // a cashier sees the till and nothing else
  if (user?.role === 'warehouse' && pathname !== '/warehouse')
    return <Navigate to="/warehouse" replace />; // warehouse staff see their warehouse and nothing else
  if (user?.role === 'pharmacist' && pathname !== '/pharmacist')
    return <Navigate to="/pharmacist" replace />; // a pharmacist sees the prescription desk and nothing else
  if (maintenance && !pathname.startsWith('/admin')) return <MaintenancePage />;
  if (busy && !pathname.startsWith('/admin')) return <BusyPage retryAfter={busy.retryAfter} />;
  if (appointmentsOnly && /^\/(shop|deals|search|cart|checkout)?\/?$/.test(pathname))
    return <Navigate to="/book" replace />; // a store that only takes bookings opens on booking: there is no catalogue or cart
  return (
    <>
      <TopProgress />
      <ImpersonationBar />
      <Routes>
        <Route path="shopper" element={<AccountPage />} />
        <Route path="account/*" element={<Navigate to={`/shopper${search}`} replace />} />
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="shop" element={<ShopPage />} />
          <Route path="product/:slug" element={<ProductPage />} />
          <Route path="deals" element={<DealsPage />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="cart" element={<CartRedirect />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="order/:number" element={<OrderSuccessPage />} />
          <Route path="book" element={<BookPage />} />
          <Route path="appointment/:number" element={<AppointmentPage />} />
          <Route path="appointments" element={<MyAppointmentsPage />} />
          <Route path="track" element={<TrackOrderPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="signup" element={<SignupPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        <Route path="branch" element={<BranchApp />} />
        <Route path="warehouse" element={<WarehouseApp />} />
        <Route path="pos" element={<PosApp />} />
        <Route path="pharmacist" element={<PharmacistApp />} />
        <Route path="admin/login" element={<AdminLogin />} />
        <Route path="admin/impersonate" element={<AdminImpersonate />} />
        <Route path="admin/forgot-password" element={<AdminForgotPassword />} />
        <Route path="admin/reset-password" element={<AdminResetPassword />} />
        <Route
          path="admin"
          element={
            <AdminGuard>
              <AdminShell />
            </AdminGuard>
          }
        >
          <Route index element={<AdminHome />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="products" element={<AdminProducts />} />
          <Route path="products/new" element={<AdminProductEdit />} />
          <Route path="products/prices" element={<AdminPrices />} />
          <Route path="products/:id" element={<AdminProductEdit />} />
          <Route path="filters" element={<AdminFilters />} />
          <Route path="import" element={<AdminImport />} />
          <Route path="email" element={<AdminEmail />} />
          <Route path="appearance" element={<AdminAppearance />} />
          <Route path="categories" element={<AdminCategories />} />
          <Route path="branches" element={<AdminBranches />} />
          <Route path="warehouses" element={<AdminWarehouses />} />
          <Route path="stock" element={<AdminStock />} />
          <Route path="pos" element={<AdminPos />} />
          <Route path="fbr" element={<AdminFbr />} />
          <Route path="tax" element={<AdminTax />} />
          <Route path="authority" element={<AdminAuthority />} />
          <Route path="couriers" element={<AdminCouriers />} />
          <Route path="payments" element={<AdminPayments />} />
          <Route path="activity" element={<AdminActivity />} />
          <Route path="loyalty" element={<AdminLoyalty />} />
          <Route path="slots" element={<AdminSlots />} />
          <Route path="whatsapp" element={<AdminWhatsapp />} />
          <Route path="menu" element={<AdminMenu />} />
          <Route path="appointments" element={<AdminAppointments />} />
          <Route path="providers" element={<AdminProviders />} />
          <Route path="marketing" element={<AdminMarketing />} />
          <Route path="prescriptions" element={<AdminRx />} />
          <Route path="inbox" element={<AdminInbox />} />
          <Route path="reviews" element={<AdminReviews />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="promotions" element={<AdminPromotions />} />
          <Route path="promotions/new" element={<AdminPromotionEdit />} />
          <Route path="promotions/:id" element={<AdminPromotionEdit />} />
          <Route path="customers" element={<AdminCustomers />} />
          <Route path="customers/:id" element={<AdminCustomerDetail />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="team" element={<AdminTeam />} />
          <Route
            path="help"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <AdminHelp />
              </Suspense>
            }
          />
          <Route
            path="help/:slug"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <AdminHelpArticle />
              </Suspense>
            }
          />
        </Route>
      </Routes>
    </>
  );
}
