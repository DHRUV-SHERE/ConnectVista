/**
 * Review aggregation helpers. Hidden (moderated) reviews never count.
 */
const mongoose = require('mongoose');
const Review = require('../models/Review');
const ServiceProvider = require('../models/ServiceProvider');

const toId = (id) => (id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id)));

/** Recompute provider.rating {average, count, breakdown} from visible reviews. */
const recalcProviderRating = async (providerId) => {
  const pid = toId(providerId);
  const rows = await Review.aggregate([
    { $match: { providerId: pid, isHidden: { $ne: true } } },
    { $group: { _id: '$rating', count: { $sum: 1 } } }
  ]);
  const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let count = 0;
  let sum = 0;
  rows.forEach((r) => {
    if (breakdown[r._id] !== undefined) breakdown[r._id] = r.count;
    count += r.count;
    sum += r._id * r.count;
  });
  const average = count ? parseFloat((sum / count).toFixed(1)) : 0;
  await ServiceProvider.updateOne({ _id: pid }, { $set: { 'rating.average': average, 'rating.count': count, 'rating.breakdown': breakdown } });
  return { average, count, breakdown };
};

/**
 * Summary {average, total, distribution{1..5}, responseRate, needsReplyCount} for a provider's visible reviews.
 * responseRate = percentage of reviews that have a provider reply.
 */
const getReviewSummary = async (providerId) => {
  const pid = toId(providerId);
  const [row] = await Review.aggregate([
    { $match: { providerId: pid, isHidden: { $ne: true } } },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              sum: { $sum: '$rating' },
              replied: {
                $sum: {
                  $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$providerReply.text', ''] } }, 0] }, 1, 0]
                }
              }
            }
          }
        ],
        dist: [{ $group: { _id: '$rating', count: { $sum: 1 } } }]
      }
    }
  ]);
  const totals = (row && row.totals[0]) || { total: 0, sum: 0, replied: 0 };
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  ((row && row.dist) || []).forEach((d) => {
    if (distribution[d._id] !== undefined) distribution[d._id] = d.count;
  });
  return {
    average: totals.total ? parseFloat((totals.sum / totals.total).toFixed(2)) : 0,
    total: totals.total,
    distribution,
    responseRate: totals.total ? parseFloat(((totals.replied / totals.total) * 100).toFixed(1)) : 0,
    needsReplyCount: totals.total - totals.replied
  };
};

module.exports = { recalcProviderRating, getReviewSummary };
