import {
  LayoutDashboard, Users, ShieldCheck, CalendarCheck, IndianRupee, MessageSquare, LifeBuoy,
  Settings, CreditCard, Wrench, Star, Receipt, Landmark, Flag, ScrollText, ListPlus, Megaphone,
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ icon: LayoutDashboard, label: 'Dashboard', path: '/admin', end: true }],
  },
  {
    label: 'People',
    items: [
      { icon: Users, label: 'Users', path: '/admin/users' },
      { icon: ShieldCheck, label: 'Verification', path: '/admin/verification' },
    ],
  },
  {
    label: 'Marketplace',
    items: [
      { icon: CalendarCheck, label: 'Bookings', path: '/admin/bookings' },
      { icon: IndianRupee, label: 'Revenue', path: '/admin/revenue' },
      { icon: Receipt, label: 'Payments', path: '/admin/payments' },
      { icon: Landmark, label: 'Payouts', path: '/admin/payouts' },
      { icon: CreditCard, label: 'Subscriptions', path: '/admin/subscriptions' },
      { icon: Wrench, label: 'Services', path: '/admin/services' },
      { icon: ListPlus, label: 'Service requests', path: '/admin/service-requests' },
      { icon: Star, label: 'Reviews', path: '/admin/reviews' },
    ],
  },
  {
    label: 'Inbox',
    items: [
      { icon: MessageSquare, label: 'Contacts', path: '/admin/contacts' },
      { icon: LifeBuoy, label: 'Support Requests', path: '/admin/support' },
      { icon: Flag, label: 'Reports', path: '/admin/reports' },
      { icon: Megaphone, label: 'Announcements', path: '/admin/broadcast' },
    ],
  },
  {
    label: 'System',
    items: [
      { icon: ScrollText, label: 'Audit log', path: '/admin/audit-log' },
      { icon: Settings, label: 'Settings', path: '/admin/settings' },
    ],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export const titleForPath = (pathname) => {
  const clean = pathname.replace(/\/+$/, '') || '/admin';
  const match = [...NAV_ITEMS].sort((a, b) => b.path.length - a.path.length).find((i) => clean === i.path || clean.startsWith(`${i.path}/`));
  return match?.label || 'Admin';
};
