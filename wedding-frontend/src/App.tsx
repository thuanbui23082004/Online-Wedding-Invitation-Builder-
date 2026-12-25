// ============================================================
// APP ROOT - Routes
// ============================================================

import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router-dom";

import PublicLandingPage from "./pages/PublicLandingPage/PublicLandingPage";

import LoadingPage, { LoadingScreen } from "./pages/Loading/Loadingpage";
import { Toaster } from 'sonner';
import { lazy, Suspense, useEffect } from 'react';
import { useAuthStore } from './store/authStore';

import { PageTransition } from './components/PageTransition';
import { RouteProgressBar } from './components/RouteProgressBar';
import { InAppBrowserBlocker } from './components/InAppBrowserBlocker';

const EditorPage = lazy(() => import('./features/editor/page/EditorPage').then(module => ({ default: module.EditorPage })));
const LandingPage = lazy(() => import('./pages/LandingPage/LandingPage'));
const LoginPage = lazy(() => import('./features/auth/pages/LoginPage'));
const SignupPage = lazy(() => import('./features/auth/pages/SignupPage'));
const ResetPasswordPage = lazy(() => import('./features/auth/pages/ResetPasswordPage'));
const MyCardsDashboard = lazy(() => import('./features/dashboard/pages/MyCards').then(module => ({ default: module.MyCards })));
const MyCardsPage = lazy(() => import('./pages/MyCardsPage/MyCardsPage').then(module => ({ default: module.MyCardsPage })));
const CardDetailPage = lazy(() => import('./pages/Dashboard/CardDetailPage/CardDetailPage'));
const Overview = lazy(() => import('./features/dashboard/pages/Overview').then(module => ({ default: module.Overview })));
const CreateCard = lazy(() => import('./features/dashboard/pages/CreateCard').then(module => ({ default: module.CreateCard })));
const Wishes = lazy(() => import('./features/dashboard/pages/Wishes').then(module => ({ default: module.Wishes })));
const RSVP = lazy(() => import('./features/dashboard/pages/RSVP').then(module => ({ default: module.RSVP })));
const ReceivedGifts = lazy(() => import('./features/dashboard/pages/ReceivedGifts').then(module => ({ default: module.ReceivedGifts })));
const AccountProfile = lazy(() => import('./features/dashboard/pages/AccountProfile').then(module => ({ default: module.AccountProfile })));
const MyPlan = lazy(() => import('./features/dashboard/pages/MyPlan').then(module => ({ default: module.MyPlan })));
const PaymentQR = lazy(() => import('./features/dashboard/pages/Paymentqr').then(module => ({ default: module.PaymentQR })));
const Feedback = lazy(() => import('./features/dashboard/pages/Feedback').then(module => ({ default: module.Feedback })));
const AdminLayout = lazy(() => import('./features/admin/layout/AdminLayout').then(module => ({ default: module.AdminLayout })));
const DashboardPage = lazy(() => import('./features/admin/pages/DashboardPage').then(module => ({ default: module.DashboardPage })));
const UsersListPage = lazy(() => import('./features/admin/pages/UsersListPage').then(module => ({ default: module.UsersListPage })));
const CardsListPage = lazy(() => import('./features/admin/pages/CardsListPage').then(module => ({ default: module.CardsListPage })));
const TemplatesListPage = lazy(() => import('./features/admin/pages/TemplatesListPage').then(module => ({ default: module.TemplatesListPage })));
const PlansPage = lazy(() => import('./features/admin/pages/PlansPage').then(module => ({ default: module.PlansPage })));
const LibraryElementsPage = lazy(() => import('./features/admin/pages/LibraryElementsPage').then(module => ({ default: module.LibraryElementsPage })));
const TemplateCategoriesPage = lazy(() => import('./features/admin/pages/TemplateCategoriesPage').then(module => ({ default: module.TemplateCategoriesPage })));
const ModerationPage = lazy(() => import('./features/admin/pages/ModerationPage').then(module => ({ default: module.ModerationPage })));
const Templates = lazy(() => import('./pages/Templates/Templates'));
const Reviews = lazy(() => import('./pages/Reviews/Reviews').then(module => ({ default: module.Reviews })));
const Contact = lazy(() => import('./pages/Contact/Contact').then(module => ({ default: module.Contact })));
const PublicViewPage = lazy(() => import('./pages/PublicViewPage/PublicViewPage').then(module => ({ default: module.PublicViewPage })));
const TemplatesDashboard = lazy(() => import('./features/dashboard/pages/TemplatesDashboard').then(module => ({ default: module.TemplatesDashboard })));

/** Redirect /share/:slug → /view/:slug (fallback khi Vercel rewrite không xử lý) */
function ShareRedirect() {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={`/view/${slug}`} replace />;
}

function App() {
  const checkAuth = useAuthStore((state) => state.checkAuth);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return (
    <BrowserRouter>
      <InAppBrowserBlocker>
      <Toaster richColors position="top-center" />
      <RouteProgressBar />
      <Suspense fallback={<LoadingScreen />}>
      <PageTransition>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<PublicLandingPage />} />
          <Route path="/home" element={<LandingPage />} />
          <Route path="/my-cards" element={<MyCardsPage />} />
          <Route path="/design" element={<EditorPage />} />
          <Route path="/design/template" element={<EditorPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/loading" element={<LoadingPage />} />
          <Route path="/templates" element={<Templates />} />
          {/* Static Pages */}

          <Route path="/reviews" element={<Reviews />} />
          <Route path="/contact" element={<Contact />} />

          {/* Dashboard routes - using feature components */}
          <Route path="/dashboard" element={<Navigate to="/dashboard/overview" replace />} />
          <Route path="/dashboard/overview" element={<Overview />} />
          <Route path="/dashboard/my-cards" element={<MyCardsDashboard />} />
          <Route path="/dashboard/create" element={<CreateCard />} />
          <Route path="/dashboard/cards/:id" element={<CardDetailPage />} />
          <Route path="/dashboard/templates" element={<TemplatesDashboard />} />
          <Route path="/dashboard/wishes" element={<Wishes />} />
          <Route path="/dashboard/rsvp" element={<RSVP />} />
          <Route path="/dashboard/gifts" element={<ReceivedGifts />} />
          <Route path="/dashboard/account" element={<AccountProfile />} />
          <Route path="/dashboard/plan" element={<MyPlan />} />
          <Route path="/dashboard/payment-qr" element={<PaymentQR />} />
          <Route path="/dashboard/feedback" element={<Feedback />} />

          {/* Admin routes — protected by AdminLayout guard */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="users" element={<UsersListPage />} />
            <Route path="cards" element={<CardsListPage />} />
            <Route path="templates" element={<TemplatesListPage />} />
            <Route path="plans" element={<PlansPage />} />
            <Route path="elements" element={<LibraryElementsPage />} />
            <Route path="categories" element={<TemplateCategoriesPage />} />
            <Route path="moderation" element={<ModerationPage />} />
          </Route>

          {/* Public wedding card viewer - no auth required */}
          <Route path="/view/:slug" element={<PublicViewPage />} />
          <Route path="/view-template/:slug" element={<PublicViewPage isTemplate />} />
          {/* Share link fallback — redirect to viewer */}
          <Route path="/share/:slug" element={<ShareRedirect />} />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </PageTransition>
      </Suspense>
      </InAppBrowserBlocker>
    </BrowserRouter>
  );
}

export default App;
