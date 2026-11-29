/**
 * Booking status audit trail helpers.
 *   record(booking, status, by, note)  -> pushes {status, at, by, note} (does not save)
 *   withHistory(bookingDocOrObject)    -> plain object guaranteed to carry statusHistory
 *                                         (old documents are backfilled from createdAt/completedAt/updatedAt)
 */
const record = (booking, status, by = 'system', note) => {
  if (!Array.isArray(booking.statusHistory)) booking.statusHistory = [];
  const entry = { status, at: new Date(), by };
  if (note) entry.note = String(note).slice(0, 500);
  booking.statusHistory.push(entry);
  return entry;
};

const backfill = (b) => {
  const history = [{ status: 'pending', at: b.createdAt, by: 'seeker' }];
  if (b.status && b.status !== 'pending') {
    const at = (b.status === 'completed' && b.completedAt) || b.updatedAt || b.createdAt;
    let by = 'provider';
    if (b.status === 'cancelled') by = b.cancelledBy || 'system';
    const note = b.status === 'rejected' ? b.rejectionReason : b.status === 'cancelled' ? b.cancellationReason : undefined;
    const entry = { status: b.status, at, by };
    if (note) entry.note = note;
    history.push(entry);
  }
  return history;
};

const withHistory = (booking) => {
  if (!booking) return booking;
  const obj = typeof booking.toObject === 'function' ? booking.toObject() : { ...booking };
  if (!Array.isArray(obj.statusHistory) || obj.statusHistory.length === 0) {
    obj.statusHistory = backfill(obj);
  }
  return obj;
};

module.exports = { record, withHistory };
