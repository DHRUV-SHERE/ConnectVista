export const inr2 = (v) => {
  const n = Number(v || 0);
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
};

export const fmtDateTime = (d) => {
  const dt = d ? new Date(d) : null;
  return dt && !Number.isNaN(dt.getTime())
    ? dt.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
};

export const PAY_TONE = { paid: 'success', pending: 'warning', failed: 'danger', refunded: 'neutral', success: 'success' };

/** Human label for an invoice payment status, from the viewer's side. */
export const payLabel = (inv, role) => {
  if (inv.paymentStatus === 'pending') return role === 'provider' ? 'Awaiting customer payment' : 'Unpaid';
  return inv.paymentStatus ? inv.paymentStatus.charAt(0).toUpperCase() + inv.paymentStatus.slice(1) : 'Unknown';
};

export const METHOD_LABEL = { razorpay: 'Online (Razorpay)', online: 'Online', cash: 'Cash', stripe: 'Card' };
