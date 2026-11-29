import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import AdminLayout from './layout/AdminLayout';
import Login from './pages/Login';
import { Spinner } from './components/ui';

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Users = lazy(() => import("./pages/Users"));
const Bookings = lazy(() => import("./pages/Bookings"));
const Revenue = lazy(() => import("./pages/Revenue"));
const Payments = lazy(() => import("./pages/Payments"));
const Payouts = lazy(() => import("./pages/Payouts"));
const Verification = lazy(() => import("./pages/Verification"));
const Subscriptions = lazy(() => import("./pages/Subscriptions"));
const Services = lazy(() => import("./pages/Services"));
const Reviews = lazy(() => import("./pages/Reviews"));
const Settings = lazy(() => import("./pages/Settings"));
const Contacts = lazy(() => import("./pages/Contacts"));
const SupportRequests = lazy(() => import("./pages/SupportRequests"));
const Reports = lazy(() => import("./pages/Reports"));
const Broadcast = lazy(() => import("./pages/Broadcast"));
const ServiceRequests = lazy(() => import("./pages/ServiceRequests"));
const AuditLog = lazy(() => import("./pages/AuditLog"));

function RouteFallback() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-brand">
      <Spinner size="lg" label="Loading page" />
    </div>
  );
}

const page = (el) => <Suspense fallback={<RouteFallback />}>{el}</Suspense>;

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/admin/login" element={<Login />} />
              <Route path="/admin" element={
                <ProtectedRoute>
                  <AdminLayout />
                </ProtectedRoute>
              }>
                <Route index element={page(<Dashboard />)} />
                <Route path="users" element={page(<Users />)} />
                <Route path="users/seekers" element={page(<Users />)} />
                <Route path="users/providers" element={page(<Users />)} />
                <Route path="bookings" element={page(<Bookings />)} />
                <Route path="revenue" element={page(<Revenue />)} />
                <Route path="payments" element={page(<Payments />)} />
                <Route path="payouts" element={page(<Payouts />)} />
                <Route path="verification" element={page(<Verification />)} />
                <Route path="subscriptions" element={page(<Subscriptions />)} />
                <Route path="services" element={page(<Services />)} />
                <Route path="reviews" element={page(<Reviews />)} />
                <Route path="contacts" element={page(<Contacts />)} />
                <Route path="support" element={page(<SupportRequests />)} />
                <Route path="broadcast" element={page(<Broadcast />)} />
                <Route path="reports" element={page(<Reports />)} />
                <Route path="service-requests" element={page(<ServiceRequests />)} />
                <Route path="audit-log" element={page(<AuditLog />)} />
                <Route path="settings" element={page(<Settings />)} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
              </Route>
              <Route path="/" element={<Navigate to="/admin" replace />} />
            </Routes>
          </Suspense>
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--line)',
                fontSize: '0.875rem', boxShadow: '0 6px 16px -4px rgb(var(--shadow-rgb) / 0.12)',
              },
              success: { iconTheme: { primary: 'var(--success)', secondary: 'var(--surface)' } },
              error: { iconTheme: { primary: 'var(--danger)', secondary: 'var(--surface)' } },
            }}
          />
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
