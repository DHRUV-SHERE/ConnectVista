import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Calendar, FileText, Bell, User } from 'lucide-react';
import { cx } from '../ui';

const menuItems = [
  { name: 'Dashboard', path: '/user/dashboard', icon: LayoutDashboard },
  { name: 'My bookings', path: '/user/bookings', icon: Calendar },
  { name: 'My invoices', path: '/user/invoices', icon: FileText },
  { name: 'Notifications', path: '/user/notifications', icon: Bell },
  { name: 'My profile', path: '/user/profile', icon: User },
];

/** Horizontal scroller on mobile, vertical rail from lg. */
const UserAccountSidebar = () => (
  <aside className="w-full shrink-0 lg:w-60">
    <nav aria-label="Account" className="flex gap-1 overflow-x-auto rounded-card border border-line bg-surface p-1.5 shadow-xs lg:flex-col lg:overflow-visible">
      {menuItems.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) =>
            cx(
              'flex h-11 shrink-0 items-center gap-3 rounded-control px-3.5 text-sm font-medium whitespace-nowrap transition-colors',
              isActive ? 'bg-brand-soft text-brand-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
            )
          }
        >
          <item.icon size={18} aria-hidden="true" />
          {item.name}
        </NavLink>
      ))}
    </nav>
  </aside>
);

export default UserAccountSidebar;
