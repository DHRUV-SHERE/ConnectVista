const Booking = require('../models/Booking');
const Invoice = require('../models/Invoice');
const WalletTransaction = require('../models/WalletTransaction');
const ServiceProvider = require('../models/ServiceProvider');
const catchAsync = require('../utils/catchAsync');
const cache = require('../utils/cache');
const { parseDateRange } = require('../utils/dateRange');

const TZ = 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const CACHE_TTL = 60 * 1000;
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const pad = (n) => String(n).padStart(2, '0');
const toDayString = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

const tzDayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
/** Calendar day (YYYY-MM-DD) of an instant in the reporting timezone, matching the $dateToString grouping. */
const tzDayString = (d) => tzDayFormat.format(d);

/** Map a YYYY-MM-DD day to the start of its bucket for the requested granularity. */
const bucketKey = (day, granularity) => {
  if (granularity === 'day') return day;
  if (granularity === 'month') return `${day.slice(0, 7)}-01`;
  // week: Monday of that week
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return toDayString(new Date(d.getTime() - dow * DAY_MS));
};

/** Every bucket key between two instants (inclusive), for zero-filled series. */
const bucketKeys = (from, to, granularity) => {
  const keys = [];
  const seen = new Set();
  for (let t = from.getTime(); t <= to.getTime() + DAY_MS - 1; t += DAY_MS) {
    const k = bucketKey(tzDayString(new Date(t)), granularity);
    if (!seen.has(k)) {
      seen.add(k);
      keys.push(k);
    }
  }
  return keys;
};

/**
 * Provider analytics.
 * @route GET /api/bookings/provider/analytics?from&to&granularity=day|week|month
 * @access Private (provider only)
 *
 * Earnings come from paid Invoices (net of platform commission), online credits from
 * WalletTransaction, booking funnel / response time / repeat customers from Booking.
 */
exports.getProviderAnalytics = catchAsync(async (req, res) => {
  const granularity = ['day', 'week', 'month'].includes(req.query.granularity) ? req.query.granularity : 'day';

  const parsed = parseDateRange(req.query) || {};
  const to = parsed.$lte || new Date();
  const from = parsed.$gte || new Date(to.getTime() - 29 * DAY_MS);
  if (from > to) {
    return res.status(400).json({ success: false, message: '`from` must not be after `to`' });
  }
  if ((to - from) / DAY_MS > MAX_RANGE_DAYS) {
    return res.status(400).json({ success: false, message: `Date range cannot exceed ${MAX_RANGE_DAYS} days` });
  }

  const provider = await ServiceProvider.findOne({ userId: req.user.id })
    .select('_id pendingEarnings walletBalance totalEarnings')
    .lean();
  if (!provider) {
    return res.status(404).json({ success: false, message: 'Provider not found' });
  }

  // Default bounds derive from "now" (different every millisecond), so key on what the client asked for
  const cacheKey = `analytics:${provider._id}:${parsed.$gte ? from.toISOString() : 'default'}:${parsed.$lte ? to.toISOString() : 'now'}:${granularity}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    res.set('X-Cache', 'HIT');
    return res.json(cached);
  }

  const providerId = provider._id;
  const bookingRange = { providerId, createdAt: { $gte: from, $lte: to } };

  const [bookingFacet, invoiceFacet, repeatAgg, onlineCredited] = await Promise.all([
    Booking.aggregate([
      { $match: bookingRange },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          byDay: [
            {
              $group: {
                _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } },
                bookings: { $sum: 1 },
                completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } }
              }
            }
          ],
          response: [
            {
              $addFields: {
                firstResponse: {
                  $arrayElemAt: [
                    {
                      $filter: {
                        input: { $ifNull: ['$statusHistory', []] },
                        as: 'h',
                        cond: { $and: [{ $in: ['$$h.status', ['accepted', 'rejected']] }, { $eq: ['$$h.by', 'provider'] }] }
                      }
                    },
                    0
                  ]
                }
              }
            },
            { $match: { 'firstResponse.at': { $exists: true } } },
            { $project: { minutes: { $divide: [{ $subtract: ['$firstResponse.at', '$createdAt'] }, 60000] } } },
            { $match: { minutes: { $gte: 0 } } },
            { $group: { _id: null, avg: { $avg: '$minutes' }, count: { $sum: 1 } } }
          ]
        }
      }
    ]),
    Invoice.aggregate([
      { $match: { providerId, paymentStatus: 'paid', invoiceDate: { $gte: from, $lte: to } } },
      {
        $facet: {
          byDay: [
            {
              $group: {
                _id: { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate', timezone: TZ } },
                gross: { $sum: '$grandTotal' },
                net: { $sum: '$netEarnings' },
                platformFee: { $sum: '$platformFee' },
                invoices: { $sum: 1 }
              }
            }
          ],
          byMethod: [
            { $group: { _id: '$paymentMethod', gross: { $sum: '$grandTotal' }, net: { $sum: '$netEarnings' }, invoices: { $sum: 1 } } }
          ],
          topServices: [
            { $unwind: '$items' },
            {
              $group: {
                _id: { $toLower: { $trim: { input: '$items.description' } } },
                name: { $first: '$items.description' },
                count: { $sum: 1 },
                revenue: { $sum: '$items.amount' }
              }
            },
            { $sort: { revenue: -1, count: -1 } },
            { $limit: 5 },
            { $project: { _id: 0, name: 1, count: 1, revenue: 1 } }
          ]
        }
      }
    ]),
    Booking.aggregate([
      { $match: { providerId, status: { $nin: ['cancelled', 'rejected'] } } },
      {
        $group: {
          _id: '$seekerId',
          total: { $sum: 1 },
          inRange: { $sum: { $cond: [{ $and: [{ $gte: ['$createdAt', from] }, { $lte: ['$createdAt', to] }] }, 1, 0] } }
        }
      },
      { $match: { inRange: { $gt: 0 } } },
      { $group: { _id: null, customers: { $sum: 1 }, repeat: { $sum: { $cond: [{ $gte: ['$total', 2] }, 1, 0] } } } }
    ]),
    WalletTransaction.aggregate([
      { $match: { providerId, type: 'online_earning', createdAt: { $gte: from, $lte: to } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ])
  ]);

  const b = bookingFacet[0] || {};
  const inv = invoiceFacet[0] || {};

  // Status breakdown (always include every status the UI may chart)
  const statusCounts = { pending: 0, accepted: 0, rejected: 0, confirmed: 0, 'in-progress': 0, completed: 0, cancelled: 0, disputed: 0 };
  (b.byStatus || []).forEach((s) => {
    statusCounts[s._id] = s.count;
  });
  const totalBookings = Object.values(statusCounts).reduce((a, c) => a + c, 0);

  // Zero-filled time series, rolled up to the requested granularity
  const series = new Map(
    bucketKeys(from, to, granularity).map((k) => [
      k,
      { date: k, bookings: 0, completed: 0, earnings: 0, grossEarnings: 0, platformFee: 0 }
    ])
  );
  const slot = (day) => series.get(bucketKey(day, granularity));
  (b.byDay || []).forEach((d) => {
    const s = slot(d._id);
    if (s) {
      s.bookings += d.bookings;
      s.completed += d.completed;
    }
  });
  (inv.byDay || []).forEach((d) => {
    const s = slot(d._id);
    if (s) {
      s.earnings = round2(s.earnings + d.net);
      s.grossEarnings = round2(s.grossEarnings + d.gross);
      s.platformFee = round2(s.platformFee + d.platformFee);
    }
  });

  const earnings = (inv.byDay || []).reduce(
    (acc, d) => ({
      net: acc.net + d.net,
      gross: acc.gross + d.gross,
      platformFee: acc.platformFee + d.platformFee,
      invoices: acc.invoices + d.invoices
    }),
    { net: 0, gross: 0, platformFee: 0, invoices: 0 }
  );

  const decided = statusCounts.completed + statusCounts.cancelled + statusCounts.rejected;
  const responded = statusCounts.accepted + statusCounts.confirmed + statusCounts['in-progress'] + statusCounts.completed;
  const repeat = repeatAgg[0] || { customers: 0, repeat: 0 };
  const response = (b.response && b.response[0]) || null;

  const payload = {
    success: true,
    data: {
      range: { from: from.toISOString(), to: to.toISOString(), granularity },
      earnings: {
        net: round2(earnings.net),
        gross: round2(earnings.gross),
        platformFee: round2(earnings.platformFee),
        paidInvoices: earnings.invoices,
        onlineCredited: round2(onlineCredited[0]?.total || 0),
        byMethod: (inv.byMethod || []).map((m) => ({
          method: m._id,
          net: round2(m.net),
          gross: round2(m.gross),
          invoices: m.invoices
        })),
        pendingPayout: round2(provider.pendingEarnings || 0),
        walletBalance: round2(provider.walletBalance || 0)
      },
      bookings: {
        total: totalBookings,
        byStatus: statusCounts
      },
      series: Array.from(series.values()),
      topServices: inv.topServices || [],
      repeatCustomers: {
        customers: repeat.customers,
        repeatCustomers: repeat.repeat,
        rate: repeat.customers ? round2((repeat.repeat / repeat.customers) * 100) : 0
      },
      responseTime: {
        averageMinutes: response ? round2(response.avg) : null,
        sampleSize: response ? response.count : 0
      },
      rates: {
        // completed / (completed + cancelled + rejected), percent
        completion: decided ? round2((statusCounts.completed / decided) * 100) : 0,
        // accepted/confirmed/in-progress/completed over all bookings, percent
        acceptance: totalBookings ? round2((responded / totalBookings) * 100) : 0,
        cancellation: totalBookings ? round2((statusCounts.cancelled / totalBookings) * 100) : 0
      }
    }
  };

  cache.set(cacheKey, payload, CACHE_TTL);
  res.set('X-Cache', 'MISS');
  res.json(payload);
});
