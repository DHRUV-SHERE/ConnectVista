import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, Outlet } from 'react-router-dom';
import { Menu, Bell } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';
import PageTransitionLoader from '../components/PageTransitionLoader';
import ServiceProviderSidebar from '../components/ServiceProvider/ServiceProviderSidebar';
import ScrollToTop from '../components/Common/ScrollToTop';
import ThemeToggle from '../components/Common/ThemeToggle';
import { Brand } from '../components/Common/CommonNavbar';
import SEO from '../components/SEO';

const TITLES = {
  dashboard: 'Dashboard',
  profile: 'Profile',
  services: 'Services & pricing',
  bookings: 'Bookings',
  reviews: 'Reviews',
  notifications: 'Notifications',
  subscription: 'Subscription',
  wallet: 'Wallet & earnings',
  invoices: 'Invoices',
  'support-requests': 'Support',
  chat: 'Messages',
  settings: 'Settings',
};
const titleFor = (pathname) => TITLES[pathname.split('/')[2] || 'dashboard'] || 'Provider area';

const KEY = 'sp-sidebar-collapsed';
const readCollapsed = () => {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
};

const ServiceProviderLayout = () => {
  const { pathname } = useLocation();
  const { user, profile } = useAuth();
  const { unreadCount } = useSocket();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsedState] = useState(readCollapsed);

  const setCollapsed = useCallback((fn) => {
    setCollapsedState((prev) => {
      const next = typeof fn === 'function' ? fn(prev) : fn;
      try { localStorage.setItem(KEY, next ? '1' : '0'); } catch { /* storage unavailable */ }
      return next;
    });
  }, []);

  // Close the mobile drawer on navigation
  useEffect(() => { setOpen(false); }, [pathname]);

  const name = profile?.businessName || user?.name || 'Business account';
  const isChat = pathname.startsWith('/service-provider/chat');

  return (
    <div className="min-h-dvh bg-bg text-ink">
      <SEO title={titleFor(pathname)} noindex />
      <a href="#provider-main" className="sr-only-focusable fixed left-3 top-3 z-[60] rounded-control bg-brand-solid px-3 py-2 text-sm font-semibold text-on-brand">
        Skip to content
      </a>

      <header className="fixed inset-x-0 top-0 z-40 h-16 border-b border-line bg-surface">
        <div className="flex h-full items-center gap-2 px-3 sm:gap-3 sm:px-5">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-controls="provider-sidebar"
            aria-expanded={open}
            className="grid size-10 place-items-center rounded-control text-ink-2 hover:bg-surface-2 lg:hidden"
          >
            <Menu size={22} />
          </button>
          <Brand size={30} />
          <div className="flex-1" />
          <ThemeToggle />
          <Link
            to="/service-provider/notifications"
            aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            className="relative grid size-10 place-items-center rounded-control text-ink-2 hover:bg-surface-2"
          >
            <Bell size={20} />
            {unreadCount > 0 && (
              <span className="tnum absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand-solid px-1 text-[0.65rem] font-bold leading-none text-on-brand">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </Link>
          <Link
            to="/service-provider/profile"
            className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-1 hover:bg-surface-2 sm:pr-3"
            aria-label="Your profile"
          >
            <span className="grid size-8 place-items-center rounded-full bg-brand-soft font-display text-sm font-bold text-brand-ink">
              {name.charAt(0).toUpperCase()}
            </span>
            <span className="hidden max-w-40 truncate text-sm font-medium text-ink sm:block">{name}</span>
          </Link>
        </div>
      </header>

      <ServiceProviderSidebar open={open} setOpen={setOpen} collapsed={collapsed} setCollapsed={setCollapsed} />

      <main
        id="provider-main"
        tabIndex={-1}
        className={`pt-16 outline-none transition-[padding] duration-300 ease-out-expo ${collapsed ? 'lg:pl-[4.75rem]' : 'lg:pl-64'}`}
      >
        <ScrollToTop />
        <div className={`mx-auto w-full px-4 py-6 sm:px-6 sm:py-8 ${isChat ? 'max-w-[96rem]' : 'max-w-[80rem]'}`}>
          <PageTransitionLoader>
            <Outlet />
          </PageTransitionLoader>
        </div>
      </main>
    </div>
  );
};

export default ServiceProviderLayout;
