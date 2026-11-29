/**
 * Booking slot helpers. A slot is (providerId, slotDate 'YYYY-MM-DD' in Asia/Kolkata, bookingTime 'HH:MM').
 * Normalising both parts makes the partial unique index on Booking effective:
 * '9:00' and '09:00', or two ISO timestamps on the same Indian calendar day, are the same slot.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// Statuses that occupy a provider's slot (must match the Booking partial unique index)
const ACTIVE_SLOT_STATUSES = ['pending', 'accepted', 'confirmed', 'in-progress'];

/** '9:5' is invalid, '9:05' -> '09:05'. Returns null when not a valid HH:MM time. */
const normalizeTime = (value) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
};

/** Calendar day in Asia/Kolkata for a Date / ISO string, as 'YYYY-MM-DD'. Null when invalid. */
const istDayKey = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
};

const todayKeyIST = () => istDayKey(new Date());

/** Weekday name ('monday'...) of a 'YYYY-MM-DD' key (a calendar property, timezone independent). */
const weekdayOfKey = (key) => WEEKDAYS[new Date(`${key}T00:00:00Z`).getUTCDay()];

/** [start, end) instants of an IST calendar day. */
const istDayRange = (key) => {
  const start = new Date(new Date(`${key}T00:00:00Z`).getTime() - IST_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
};

module.exports = { ACTIVE_SLOT_STATUSES, normalizeTime, istDayKey, todayKeyIST, weekdayOfKey, istDayRange };
