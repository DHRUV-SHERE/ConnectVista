import { memo, useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, User, Calendar, Star, Bell, CreditCard, Settings, LogOut, Wallet,
  FileText, Headset, Wrench, MessageSquare, BadgeCheck, Clock3, ShieldAlert, PanelLeftClose, PanelLeftOpen, X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSocket } from '../../contexts/SocketContext';
import { notificationAPI } from '../../services/notificationAPI';
import { Brand } from '../Common/CommonNavbar';
import { cx } from '../ui';

const NAV = [
  { name: 'Dashboard', href: '/service-provider/dashboard', icon: LayoutDashboard, end: true },
  { name: 'Bookings', href: '/service-provider/bookings', icon: Calendar, category: 'booking' },
  { name: 'Services', href: '/service-provider/services', icon: Wrench },
  { name: 'Messages', href: '/service-provider/chat', icon: MessageSquare },
  { name: 'Reviews', href: '/service-provider/reviews', icon: Star, category: 'review' },
  { name: 'Wallet & Earnings', href: '/service-provider/wallet', icon: Wallet, category: 'payment' },
  { name: 'Invoices', href: '/service-provider/invoices', icon: FileText },
  { name: 'Subscription', href: '/service-provider/subscription', icon: CreditCard },
  { name: 'Notifications', href: '/service-provider/notifications', icon: Bell, category: 'total' },
  { name: 'Profile', href: '/service-provider/profile', icon: User },
  { name: 'Support', href: '/service-provider/support-requests', icon: Headset },
  { name: 'Settings', href: '/service-provider/settings', icon: Settings },
];

const FOCUSABLE = 'a[href],button:not([disabled])';

const Count = ({ n, collapsed }) => {
  if (!n || n <= 0) return null;
  return (
    <span
      className={cx(
        'tnum grid h-5 min-w-5 place-items-center rounded-full bg-brand-solid px-1.5 text-[0.7rem] font-bold leading-none text-on-brand',
        collapsed ? 'absolute right-1.5 top-1' : 'ml-auto'
      )}
      aria-label={`${n} unread`}
    >
      {n > 99 ? '99+' : n}
    </span>
  );
};

function Verification({ profile, collapsed }) {
  let tone = 'text-ink-3';
  let Icon = ShieldAlert;
  let text = 'Not verified';
  if (profile?.isVerified) { tone = 'text-success'; Icon = BadgeCheck; text = 'Verified business'; }
  else if (profile?.verificationStatus === 'pending') { tone = 'text-warning'; Icon = Clock3; text = 'Verification pending'; }
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-xs font-medium', tone)} title={collapsed ? text : undefined}>
      <Icon size={14} aria-hidden="true" />
      {!collapsed && text}
    </span>
  );
}

const ServiceProviderSidebar = ({ open, setOpen, collapsed, setCollapsed }) => {
  const { user, profile, logout } = useAuth();
  const { unreadCount, categoryCounts, setInitialCounts } = useSocket();
  const drawerRef = useRef(null);

  useEffect(() => {
    let alive = true;
    notificationAPI
      .getCategoryCounts()
      .then((r) => { if (alive && r?.success) setInitialCounts(r.data); })
      .catch(() => {});
    return () => { alive = false; };
  }, [setInitialCounts]);

  // Mobile drawer: Esc closes, focus moves in, body scroll locked
  useEffect(() => {
    if (!open) return undefined;
    const isMobile = window.matchMedia('(max-width: 1023px)').matches;
    if (!isMobile) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawerRef.current?.querySelector(FOCUSABLE)?.focus();
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);

  const name = profile?.businessName || user?.name || 'Business account';
  const initial = (name || 'B').charAt(0).toUpperCase();
  const countFor = (item) => (item.category === 'total' ? unreadCount : item.category ? categoryCounts?.[item.category] || 0 : 0);

  const handleLogout = async () => {
    setOpen(false);
    try { await logout(); } catch (e) { console.error('Logout failed:', e); }
  };

  return (
    <>
      <div
        className={cx(
          'fixed inset-0 z-40 bg-ink/50 transition-opacity duration-300 lg:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />
      <aside
        ref={drawerRef}
        id="provider-sidebar"
        aria-label="Provider navigation"
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line bg-surface transition-[transform,width] duration-300 ease-out-expo',
          'lg:top-16 lg:z-30 lg:max-w-none',
          collapsed ? 'lg:w-[4.75rem]' : 'lg:w-64',
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-line px-4 lg:hidden">
          <Brand size={28} />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="grid size-9 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        <div className={cx('flex items-center gap-3 border-b border-line p-4', collapsed && 'lg:justify-center lg:px-2')}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft font-display text-base font-bold text-brand-ink">
            {initial}
          </span>
          <div className={cx('min-w-0', collapsed && 'lg:hidden')}>
            <p className="truncate text-sm font-semibold text-ink">{name}</p>
            <Verification profile={profile} />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3" aria-label="Provider sections">
          <ul className="flex flex-col gap-0.5">
            {NAV.map((item) => {
              const Icon = item.icon;
              const n = countFor(item);
              return (
                <li key={item.href}>
                  <NavLink
                    to={item.href}
                    end={item.end}
                    onClick={() => setOpen(false)}
                    title={collapsed ? item.name : undefined}
                    className={({ isActive }) =>
                      cx(
                        'relative flex h-11 items-center gap-3 rounded-control px-3 text-[0.92rem] font-medium transition-colors duration-150',
                        collapsed && 'lg:justify-center lg:px-0',
                        isActive ? 'bg-brand-soft text-brand-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                      )
                    }
                  >
                    <Icon size={19} aria-hidden="true" className="shrink-0" />
                    <span className={cx(collapsed && 'lg:sr-only')}>{item.name}</span>
                    <Count n={n} collapsed={collapsed} />
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex flex-col gap-0.5 border-t border-line p-3">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-pressed={collapsed}
            className={cx(
              'hidden h-10 items-center gap-3 rounded-control px-3 text-sm font-medium text-ink-3 hover:bg-surface-2 hover:text-ink lg:flex',
              collapsed && 'justify-center px-0'
            )}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            <span className={cx(collapsed && 'sr-only')}>Collapse</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Log out' : undefined}
            className={cx(
              'flex h-11 items-center gap-3 rounded-control px-3 text-[0.92rem] font-medium text-danger hover:bg-danger-soft',
              collapsed && 'lg:justify-center lg:px-0'
            )}
          >
            <LogOut size={19} aria-hidden="true" />
            <span className={cx(collapsed && 'lg:sr-only')}>Log out</span>
          </button>
        </div>
      </aside>
    </>
  );
};

export default memo(ServiceProviderSidebar);
