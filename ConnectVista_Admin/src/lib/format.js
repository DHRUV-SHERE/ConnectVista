const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN');
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

export const formatCurrency = (v) => inr.format(Number(v) || 0);
export const formatNumber = (v) => num.format(Number(v) || 0);
export const formatCompact = (v) => compact.format(Number(v) || 0);

const toDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const formatDate = (v) => {
  const d = toDate(v);
  return d ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
};

export const formatDateTime = (v) => {
  const d = toDate(v);
  return d
    ? d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-';
};

export const timeAgo = (v) => {
  const d = toDate(v);
  if (!d) return '-';
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(v);
};

export const titleCase = (s) =>
  String(s ?? '')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const initials = (name) =>
  String(name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || '?';

/** Is `value` inside [from, to] (inclusive, yyyy-mm-dd strings; either may be empty)? */
export const inDateRange = (value, from, to) => {
  if (!from && !to) return true;
  const d = toDate(value);
  if (!d) return false;
  if (from && d < new Date(`${from}T00:00:00`)) return false;
  if (to && d > new Date(`${to}T23:59:59.999`)) return false;
  return true;
};

export const toneForStatus = (status) => {
  switch (String(status || '').toLowerCase()) {
    case 'active': case 'approved': case 'verified': case 'completed': case 'resolved': case 'paid':
    case 'fully-paid': case 'visiting-paid': case 'success':
      return 'success';
    case 'pending': case 'open': case 'in-progress': case 'reviewed': case 'accepted': case 'confirmed':
    case 'partial': case 'medium':
      return 'warning';
    case 'rejected': case 'cancelled': case 'inactive': case 'suspended': case 'disputed': case 'expired':
    case 'failed': case 'urgent': case 'high':
      return 'danger';
    default:
      return 'neutral';
  }
};
export const EMPTY_RANGE = { from: '', to: '' };
