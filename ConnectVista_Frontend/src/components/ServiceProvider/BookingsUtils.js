export const STATUS = {
  pending: { label: 'Pending review', tone: 'warning', dot: 'bg-warning' },
  accepted: { label: 'Accepted', tone: 'brand', dot: 'bg-brand-solid' },
  confirmed: { label: 'Confirmed', tone: 'brand', dot: 'bg-brand-solid' },
  'in-progress': { label: 'In progress', tone: 'brand', dot: 'bg-brand-solid' },
  completed: { label: 'Completed', tone: 'success', dot: 'bg-success' },
  cancelled: { label: 'Cancelled', tone: 'danger', dot: 'bg-danger' },
  rejected: { label: 'Rejected', tone: 'danger', dot: 'bg-danger' },
};

export const formatDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const formatTime = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':');
  const hour = parseInt(h, 10);
  return `${hour % 12 || 12}:${m} ${hour >= 12 ? 'PM' : 'AM'}`;
};

const pad = (n) => String(n).padStart(2, '0');
export const dateKey = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;

/** Seeker contact lives on the populated User (seekerId.userId). */
export const contactOf = (seeker) => (seeker?.userId && typeof seeker.userId === 'object' ? seeker.userId : seeker?.user) || {};
