import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Menu, X, User, Bell, LogOut, Home, Compass, CalendarCheck, FileText, Info, Mail, CheckCheck, LifeBuoy,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSocket } from "../../contexts/SocketContext";
import { useAuth } from "../../contexts/AuthContext";
import { serviceAPI } from "../../services/serviceAPI";
import resources from "../../resources";
import ThemeToggle from "../Common/ThemeToggle";
import { Skeleton, cx } from "../ui";

const primaryLinks = [
  { to: "/user/home", label: "Home", icon: Home },
  { to: "/user/services", label: "Services", icon: Compass },
  { to: "/user/bookings", label: "Bookings", icon: CalendarCheck },
  { to: "/user/invoices", label: "Invoices", icon: FileText },
];
const secondaryLinks = [
  { to: "/user/about", label: "About", icon: Info },
  { to: "/user/contact", label: "Contact", icon: Mail },
  { to: "/user/support", label: "Support", icon: LifeBuoy },
];
const bottomLinks = [
  primaryLinks[0],
  primaryLinks[1],
  primaryLinks[2],
  { to: "/user/notifications", label: "Alerts", icon: Bell, badge: true },
  { to: "/user/profile", label: "Profile", icon: User },
];

const timeAgo = (d) => {
  const s = Math.floor((Date.now() - new Date(d)) / 1000);
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

const UserBrand = () => (
  <Link to="/user/home" className="flex shrink-0 items-center gap-2.5 rounded-lg" aria-label="ConnectVista home">
    <img src={resources.Logo.src} alt="" width="32" height="32" className="size-8 object-contain" />
    <span className="font-display text-[1.3rem] font-bold tracking-tight text-ink">
      Connect<span className="text-brand">Vista</span>
    </span>
  </Link>
);

const UnreadDot = ({ count }) =>
  count > 0 ? (
    <span className="tnum absolute -right-0.5 -top-0.5 grid min-w-[1.1rem] place-items-center rounded-full bg-brand-solid px-1 text-[0.65rem] font-semibold leading-[1.1rem] text-on-brand">
      {count > 99 ? "99+" : count}
    </span>
  ) : null;

function NotificationsPopover({ unreadCount, setInitialUnreadCount, updateUnreadCount }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null); // null = loading
  const [error, setError] = useState(false);
  const wrap = useRef(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setError(false);
    setItems(null);
    try {
      const res = await serviceAPI.getNotifications({ limit: 5 });
      if (res.success) setItems(res.data.notifications || []);
      else setError(true);
    } catch {
      setError(true);
    }
  }, []);

  // initial unread count
  useEffect(() => {
    serviceAPI
      .getUnreadCount()
      .then((res) => res.success && setInitialUnreadCount(res.data.unreadCount))
      .catch((e) => console.error("Failed to fetch unread count:", e));
  }, [setInitialUnreadCount]);

  useEffect(() => { if (open) load(); }, [open, load]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markRead = async (n) => {
    setOpen(false);
    if (!n.isRead) {
      try {
        await serviceAPI.markNotificationAsRead(n._id);
        const res = await serviceAPI.getUnreadCount();
        if (res.success) updateUnreadCount(res.data.unreadCount);
      } catch (e) {
        console.error("Failed to mark notification as read:", e);
      }
    }
    navigate("/user/notifications");
  };

  const markAll = async () => {
    try {
      await serviceAPI.markAllNotificationsAsRead();
      updateUnreadCount(0);
      setItems((prev) => prev?.map((n) => ({ ...n, isRead: true })) ?? prev);
    } catch (e) {
      console.error("Failed to mark all as read:", e);
    }
  };

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="true"
        className="relative grid size-10 place-items-center rounded-control text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink cursor-pointer"
      >
        <Bell size={19} aria-hidden="true" />
        <UnreadDot count={unreadCount} />
      </button>

      {open && (
        <div className="fixed inset-x-3 top-[calc(var(--nav-h)+0.25rem)] z-[70] animate-pop overflow-hidden rounded-card border border-line bg-surface shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-base font-semibold text-ink">Notifications</h2>
            {unreadCount > 0 && (
              <button type="button" onClick={markAll} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline cursor-pointer">
                <CheckCheck size={15} aria-hidden="true" />Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[22rem] overflow-y-auto">
            {items === null && !error && (
              <div className="space-y-3 p-4" aria-busy="true">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            )}
            {error && (
              <div className="p-6 text-center text-sm text-ink-2">
                Could not load notifications.{" "}
                <button type="button" onClick={load} className="font-medium text-brand hover:underline cursor-pointer">Retry</button>
              </div>
            )}
            {items?.length === 0 && <p className="p-8 text-center text-sm text-ink-2">You are all caught up.</p>}
            {items?.map((n) => (
              <button
                key={n._id}
                type="button"
                onClick={() => markRead(n)}
                className={cx(
                  "flex w-full items-start gap-3 border-b border-line px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-surface-2 cursor-pointer",
                  !n.isRead && "bg-brand-soft/60"
                )}
              >
                <span aria-hidden="true" className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.isRead ? "bg-transparent" : "bg-brand-solid")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{n.title}</span>
                  <span className="mt-0.5 line-clamp-2 block text-sm text-ink-2">{n.message}</span>
                  <span className="mt-1 block text-xs text-ink-3">{timeAgo(n.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
          <Link to="/user/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-3 text-center text-sm font-medium text-brand hover:bg-surface-2">
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}

const desktopLink = ({ isActive }) =>
  cx(
    "rounded-control px-3 py-2 text-[0.95rem] font-medium transition-colors",
    isActive ? "bg-brand-soft text-brand-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
  );

const Navbar = () => {
  const { unreadCount, setInitialUnreadCount, updateUnreadCount } = useSocket();
  const { logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState(false);

  useEffect(() => { setDrawer(false); }, [location.pathname]);

  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => e.key === "Escape" && setDrawer(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [drawer]);

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-line bg-bg/90 backdrop-blur-md">
        <div className="container-page flex h-[var(--nav-h)] items-center justify-between gap-4">
          <UserBrand />

          <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
            {[...primaryLinks, ...secondaryLinks].map((l) => (
              <NavLink key={l.to} to={l.to} className={desktopLink}>{l.label}</NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            <NotificationsPopover unreadCount={unreadCount} setInitialUnreadCount={setInitialUnreadCount} updateUnreadCount={updateUnreadCount} />
            <ThemeToggle />
            <Link
              to="/user/profile"
              aria-label="Profile"
              className="ml-1 hidden h-10 items-center gap-2 rounded-control bg-brand-solid px-4 text-sm font-semibold text-on-brand shadow-sm transition-colors hover:bg-brand-strong lg:inline-flex"
            >
              <User size={16} aria-hidden="true" />Profile
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Log out"
              className="hidden size-10 place-items-center rounded-control text-ink-2 transition-colors hover:bg-danger-soft hover:text-danger lg:grid cursor-pointer"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setDrawer(true)}
              aria-label="Open menu"
              aria-expanded={drawer}
              className="grid size-10 place-items-center rounded-control text-ink-2 hover:bg-surface-2 lg:hidden cursor-pointer"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {drawer && (
        <div className="fixed inset-0 z-[80] lg:hidden">
          <div className="absolute inset-0 animate-fade bg-ink/50" onClick={() => setDrawer(false)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 right-0 flex w-[min(20rem,88vw)] animate-pop flex-col bg-surface shadow-pop">
            <div className="flex h-[var(--nav-h)] items-center justify-between border-b border-line px-4">
              <span className="font-display text-lg font-semibold text-ink">Menu</span>
              <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2 cursor-pointer">
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Menu" className="flex-1 overflow-y-auto p-3">
              {[...primaryLinks, ...secondaryLinks, { to: "/user/notifications", label: "Notifications", icon: Bell }, { to: "/user/profile", label: "Profile", icon: User }].map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  className={({ isActive }) => cx("flex h-12 items-center gap-3 rounded-control px-3 font-medium", isActive ? "bg-brand-soft text-brand-ink" : "text-ink-2 hover:bg-surface-2")}
                >
                  <l.icon size={19} aria-hidden="true" />{l.label}
                </NavLink>
              ))}
            </nav>
            <div className="border-t border-line p-3">
              <button type="button" onClick={handleLogout} className="flex h-12 w-full items-center gap-3 rounded-control px-3 font-medium text-danger hover:bg-danger-soft cursor-pointer">
                <LogOut size={19} aria-hidden="true" />Log out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile bottom navigation */}
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <ul className="grid grid-cols-5">
          {bottomLinks.map((l) => (
            <li key={l.to}>
              <NavLink
                to={l.to}
                className={({ isActive }) =>
                  cx("relative flex h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-medium transition-colors", isActive ? "text-brand" : "text-ink-3 hover:text-ink")
                }
              >
                <span className="relative">
                  <l.icon size={21} aria-hidden="true" />
                  {l.badge && <UnreadDot count={unreadCount} />}
                </span>
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
};

export default Navbar;
