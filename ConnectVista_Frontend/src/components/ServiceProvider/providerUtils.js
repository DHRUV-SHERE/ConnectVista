export const inr = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;

export const fmtDate = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  const dt = d ? new Date(d) : null;
  return dt && !Number.isNaN(dt.getTime()) ? dt.toLocaleDateString('en-IN', opts) : '-';
};

export const dayKey = (d) => {
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

/** Download rows (array of arrays) as a CSV file. */
export function downloadCSV(filename, rows) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob([`${'﻿'}${rows.map((r) => r.map(esc).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const BOOKING_STATUS = {
  pending: { label: 'Pending', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'brand' },
  confirmed: { label: 'Confirmed', tone: 'brand' },
  'in-progress': { label: 'In progress', tone: 'brand' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  rejected: { label: 'Rejected', tone: 'danger' },
};

export const formatMinutes = (m) => {
  if (m == null) return 'N/A';
  if (m < 60) return `${Math.round(m)} min`;
  const h = m / 60;
  return h < 24 ? `${+h.toFixed(1)} h` : `${+(h / 24).toFixed(1)} d`;
};

/** Client-side mirror of the backend bank-details rules. Returns { field: message } (empty when valid). */
export const validateBank = (b = {}) => {
  const e = {};
  if (!String(b.accountHolder || '').trim()) e.accountHolder = 'Enter the account holder name.';
  if (!String(b.bankName || '').trim()) e.bankName = 'Enter the bank name.';
  if (!/^\d{6,20}$/.test(String(b.accountNumber || '').trim())) e.accountNumber = 'Account number must be 6 to 20 digits.';
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(b.ifscCode || '').trim().toUpperCase())) e.ifscCode = 'IFSC must be 11 characters, e.g. HDFC0001234.';
  return e;
};
