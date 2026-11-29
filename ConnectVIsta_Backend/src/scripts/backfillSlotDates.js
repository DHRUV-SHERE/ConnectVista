/**
 * Migration: backfill Booking.slotDate (IST day key) and zero-pad bookingTime on legacy bookings.
 *
 * NOT run automatically. Run once after deploying the slot-uniqueness change:
 *   node src/scripts/backfillSlotDates.js --dry-run    (report only, writes nothing)
 *   node src/scripts/backfillSlotDates.js              (apply)
 *
 * Safe to re-run (only touches documents without slotDate). The partial unique index
 * {providerId, slotDate, bookingTime} only covers documents that HAVE slotDate and an active status,
 * so legacy rows never block index creation. If two legacy ACTIVE bookings occupy the same
 * provider/day/time, the oldest gets slotDate and the later ones are left without it (and listed in
 * the report) so the index can still be built; resolve those by hand (cancel / reschedule one).
 * Uses the raw collection: no schema hooks, no validation, no updatedAt change.
 */
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const { ACTIVE_SLOT_STATUSES, normalizeTime, istDayKey } = require('../utils/slots');

dotenv.config();

const DRY = process.argv.includes('--dry-run');

const run = async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/connectvista';
  await mongoose.connect(uri);
  const col = mongoose.connection.collection('bookings');
  console.log(`${DRY ? '[dry-run] ' : ''}Backfilling slotDate on db "${mongoose.connection.name}"`);

  // Slots already taken by active bookings that have a slotDate
  const taken = new Set();
  const existing = col.find(
    { slotDate: { $exists: true }, status: { $in: ACTIVE_SLOT_STATUSES } },
    { projection: { providerId: 1, slotDate: 1, bookingTime: 1 } }
  );
  for await (const b of existing) taken.add(`${b.providerId}|${b.slotDate}|${b.bookingTime}`);

  const cursor = col
    .find({ slotDate: { $exists: false } }, { projection: { providerId: 1, bookingDate: 1, bookingTime: 1, status: 1 } })
    .sort({ createdAt: 1, _id: 1 });

  let scanned = 0;
  let updated = 0;
  const invalid = [];
  const duplicates = [];
  let ops = [];

  const flush = async () => {
    if (!ops.length) return;
    if (!DRY) await col.bulkWrite(ops, { ordered: false });
    updated += ops.length;
    ops = [];
  };

  for await (const b of cursor) {
    scanned += 1;
    const slotDate = istDayKey(b.bookingDate);
    const time = normalizeTime(b.bookingTime);
    if (!slotDate || !time) {
      invalid.push(String(b._id));
      continue;
    }
    if (ACTIVE_SLOT_STATUSES.includes(b.status)) {
      const key = `${b.providerId}|${slotDate}|${time}`;
      if (taken.has(key)) {
        duplicates.push({ id: String(b._id), providerId: String(b.providerId), slotDate, time });
        continue;
      }
      taken.add(key);
    }
    ops.push({ updateOne: { filter: { _id: b._id, slotDate: { $exists: false } }, update: { $set: { slotDate, bookingTime: time } } } });
    if (ops.length >= 500) await flush();
  }
  await flush();

  console.log(`Scanned ${scanned}, ${DRY ? 'would update' : 'updated'} ${updated}`);
  if (invalid.length) console.log(`Invalid date/time (left untouched): ${invalid.length}`, invalid.slice(0, 20));
  if (duplicates.length) {
    console.log(`Legacy ACTIVE duplicates left without slotDate (resolve manually): ${duplicates.length}`);
    duplicates.slice(0, 50).forEach((d) => console.log('  ', JSON.stringify(d)));
  }
  console.log('Next: make sure the index exists (AUTO_INDEX=true on boot, or Booking.syncIndexes()).');
  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error('Backfill failed:', err.message);
  try {
    await mongoose.disconnect();
  } catch (_) {
    /* ignore */
  }
  process.exit(1);
});
