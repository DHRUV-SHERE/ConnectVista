import { lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "./contexts/AuthContext";
import ProtectedRoute from "./routes/ProtectedRoutes";
import CommonHome from "./pages/Common/CommonHome";




import Layout from "./layout/CommonLayout";
import { ModalProvider } from "./contexts/ModalContext";
import { SocketProvider } from "./contexts/SocketContext";
import ScrollToTop from "./components/Common/ScrollToTop";
import { ThemeProvider } from "./contexts/ThemeContext";
import ErrorBoundary from "./utils/ErrorBoundary";

// Import layouts and components

const CommonAbout = lazy(() => import("./pages/Common/CommonAbout"));
const CommonContact = lazy(() => import("./pages/Common/CommonContact"));
const LoginPage = lazy(() => import("./pages/Login"));
const SignupSelection = lazy(() => import("./pages/SignupSelector"));
const ForgotPassword = lazy(() => import("./pages/Common/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/Common/ResetPassword"));
const VerifyEmail = lazy(() => import("./pages/Common/VerifyEmail"));
const UserSignup = lazy(() => import("./pages/User/UserSignup"));
const ServiceProviderSignup = lazy(() => import("./pages/ServiceProvider/ServiceProviderSignup"));
const ServiceProviderVerification = lazy(() => import("./pages/ServiceProvider/ServiceProviderVerification"));
const UnauthorizedPage = lazy(() => import("./pages/Common/Unauthorized"));
const ErrorPage = lazy(() => import("./pages/Common/Error"));
const Error500 = lazy(() => import("./pages/Common/Error500"));
const Error503 = lazy(() => import("./pages/Common/Error503"));
const TermsOfService = lazy(() => import("./pages/Common/TermsOfService"));
const PrivacyPolicy = lazy(() => import("./pages/Common/PrivacyPolicy"));
const RefundPolicy = lazy(() => import("./pages/Common/RefundPolicy"));
const CookiePolicy = lazy(() => import("./pages/Common/CookiePolicy"));
const UserLayout = lazy(() => import("./layout/UserLayout"));
const ServiceProviderLayout = lazy(() => import("./layout/ServiceProviderLayout"));
const UserHome = lazy(() => import("./pages/User/UserHome"));
const UserDashboard = lazy(() => import("./pages/User/UserDashboard"));
const UserServices = lazy(() => import("./pages/User/UserServices"));
const UserExplore = lazy(() => import("./pages/User/UserExplore"));
const UserProfile = lazy(() => import("./pages/User/UserProfile"));
const UserNotification = lazy(() => import("./pages/User/UserNotification"));
const UserBookings = lazy(() => import("./pages/User/UserBookings"));
const UserInvoices = lazy(() => import("./pages/User/UserInvoices"));
const UserSupport = lazy(() => import("./pages/User/UserSupport"));
const ServiceProviderDashboard = lazy(() => import("./pages/ServiceProvider/ServiceProviderDashboard"));
const ServiceProviderProfile = lazy(() => import("./pages/ServiceProvider/ServiceProviderProfile"));
const ServiceManagement = lazy(() => import("./pages/ServiceProvider/ServiceManagement"));
const ServiceProviderNotification = lazy(() => import("./pages/ServiceProvider/ServiceProviderNotification"));
const ServiceProviderBookings = lazy(() => import("./pages/ServiceProvider/ServiceProviderBookings"));
const ServiceProviderReviews = lazy(() => import("./pages/ServiceProvider/ServiceProviderReviews"));
const ServiceProviderSettings = lazy(() => import("./pages/ServiceProvider/ServiceProviderSettings"));
const ServiceProviderSubscription = lazy(() => import("./pages/ServiceProvider/ServiceProviderSubscription"));
const ServiceProviderWallet = lazy(() => import("./pages/ServiceProvider/ServiceProviderWallet"));
const ServiceProviderInvoices = lazy(() => import("./pages/ServiceProvider/ServiceProviderInvoices"));
const PaymentPage = lazy(() => import("./pages/PaymentPage"));
const Chat = lazy(() => import("./pages/Common/Chat"));
const ServiceProviderSupportRequests = lazy(() => import("./pages/ServiceProvider/ServiceProviderSupportRequests"));

function RouteFallback() {
  return (
    <div role="status" aria-label="Loading" style={{ minHeight: "100vh", display: "flex", alignItems: "flex-start", paddingTop: "30vh", boxSizing: "border-box", justifyContent: "center" }}>
      <div style={{ width: 40, height: 40, borderRadius: "50%", border: "4px solid var(--line, #dde4ed)", borderTopColor: "var(--brand-solid, #1b6fd0)", animation: "cv-spin .8s linear infinite" }} />
      <style>{"@keyframes cv-spin{to{transform:rotate(360deg)}}"}</style>
    </div>
  );
}

// Resets the error boundary on navigation
function RoutedBoundary({ children }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <ThemeProvider>
    <AuthProvider>
      <SocketProvider>
        <ModalProvider>
          <Router>
          <ScrollToTop />
          <Toaster
            position="bottom-right"
            reverseOrder={false}
            toastOptions={{
              duration: 4000,
              style: {
                background: 'var(--surface)',
                color: 'var(--ink)',
                border: '1px solid var(--line)',
                borderRadius: '12px',
                boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                padding: '12px 20px',
              },
              iconTheme: { primary: 'var(--brand-solid)', secondary: 'var(--on-brand)' },
            }}
          />
          <RoutedBoundary>
<Suspense fallback={<RouteFallback />}>
<Routes>
            {/* ✅ Public Routes WITH Layout (Header/Footer) */}
            <Route element={<Layout />}>
              <Route path="/" element={<Suspense fallback={<RouteFallback />}><CommonHome /></Suspense>} />
              <Route path="/about" element={<Suspense fallback={<RouteFallback />}><CommonAbout /></Suspense>} />
              <Route path="/contact" element={<Suspense fallback={<RouteFallback />}><CommonContact /></Suspense>} />
              <Route path="/unauthorized" element={<Suspense fallback={<RouteFallback />}><UnauthorizedPage /></Suspense>} />
            </Route>

            {/* ✅ Legal Pages (WITHOUT Layout for full screen) */}
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/refund" element={<RefundPolicy />} />
            <Route path="/cookies" element={<CookiePolicy />} />

            {/* ✅ Error Pages (WITHOUT Layout for full screen) */}
            <Route path="/error/500" element={<Error500 />} />
            <Route path="/error/503" element={<Error503 />} />

            {/* ✅ Auth Routes WITHOUT Layout */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />
            <Route path="/verify-email/:token" element={<VerifyEmail />} />
            <Route path="/signup" element={<SignupSelection />} />
            <Route path="/user/signup" element={<UserSignup />} />
            <Route path="/payment" element={<PaymentPage />} />
            <Route
              path="/service-provider/signup"
              element={<ServiceProviderSignup />}
            />

            {/* ✅ User Protected Routes */}
            <Route path="/user" element={
              <ProtectedRoute allowedRoles={['seeker']}>
                <UserLayout />
              </ProtectedRoute>
            }>
              <Route index element={<Suspense fallback={<RouteFallback />}><UserHome /></Suspense>} />
              <Route path="home" element={<Suspense fallback={<RouteFallback />}><UserHome /></Suspense>} />
              <Route path="dashboard" element={<Suspense fallback={<RouteFallback />}><UserDashboard /></Suspense>} />
              <Route path="services" element={<Suspense fallback={<RouteFallback />}><UserServices /></Suspense>} />
              <Route path="explore" element={<Suspense fallback={<RouteFallback />}><UserExplore /></Suspense>} />
              <Route path="profile" element={<Suspense fallback={<RouteFallback />}><UserProfile /></Suspense>} />
              <Route path="notifications" element={<Suspense fallback={<RouteFallback />}><UserNotification /></Suspense>} />
              <Route path="bookings" element={<Suspense fallback={<RouteFallback />}><UserBookings /></Suspense>} />
              <Route path="invoices" element={<Suspense fallback={<RouteFallback />}><UserInvoices /></Suspense>} />
              <Route path="support" element={<Suspense fallback={<RouteFallback />}><UserSupport /></Suspense>} />
              <Route path="chat" element={<Suspense fallback={<RouteFallback />}><Chat /></Suspense>} />
              <Route path="chat/:bookingId" element={<Suspense fallback={<RouteFallback />}><Chat /></Suspense>} />
              <Route path="about" element={<Suspense fallback={<RouteFallback />}><CommonAbout /></Suspense>} />
              <Route path="contact" element={<Suspense fallback={<RouteFallback />}><CommonContact /></Suspense>} />
            </Route>

            {/* ✅ Service Provider Protected Routes */}
            <Route path="/service-provider" element={
              <ProtectedRoute allowedRoles={['provider']} checkVerification={true}>
                <ServiceProviderLayout />
              </ProtectedRoute>
            }>
              <Route index element={<Suspense fallback={<RouteFallback />}><ServiceProviderDashboard /></Suspense>} />
              <Route path="dashboard" element={<Suspense fallback={<RouteFallback />}><ServiceProviderDashboard /></Suspense>} />
              <Route path="profile" element={<Suspense fallback={<RouteFallback />}><ServiceProviderProfile /></Suspense>} />
              <Route path="services" element={<Suspense fallback={<RouteFallback />}><ServiceManagement /></Suspense>} />
              <Route path="bookings" element={<Suspense fallback={<RouteFallback />}><ServiceProviderBookings /></Suspense>} />
              <Route path="reviews" element={<Suspense fallback={<RouteFallback />}><ServiceProviderReviews /></Suspense>} />
              <Route path="notifications" element={<Suspense fallback={<RouteFallback />}><ServiceProviderNotification /></Suspense>} />
              <Route path="subscription" element={<Suspense fallback={<RouteFallback />}><ServiceProviderSubscription /></Suspense>} />
              <Route path="wallet" element={<Suspense fallback={<RouteFallback />}><ServiceProviderWallet /></Suspense>} />
              <Route path="invoices" element={<Suspense fallback={<RouteFallback />}><ServiceProviderInvoices /></Suspense>} />
              <Route path="support-requests" element={<Suspense fallback={<RouteFallback />}><ServiceProviderSupportRequests /></Suspense>} />
              <Route path="chat" element={<Suspense fallback={<RouteFallback />}><Chat /></Suspense>} />
              <Route path="chat/:bookingId" element={<Suspense fallback={<RouteFallback />}><Chat /></Suspense>} />
              <Route path="settings" element={<Suspense fallback={<RouteFallback />}><ServiceProviderSettings /></Suspense>} />
            </Route>

            {/* ✅ Service Provider Verification */}
            <Route path="/service-provider/verify" element={
              <ProtectedRoute allowedRoles={['provider']}>
                <ServiceProviderVerification />
              </ProtectedRoute>
            } />

            {/* ✅ Error Routes */}
            <Route path="*" element={<ErrorPage />} />
          </Routes>
</Suspense>
</RoutedBoundary>
          </Router>
        </ModalProvider>
      </SocketProvider>
    </AuthProvider>
    </ThemeProvider>
  );
}

export default App;