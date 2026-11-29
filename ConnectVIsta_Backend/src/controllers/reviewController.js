const logger = require('../utils/logger');
const Review = require('../models/Review');
const Booking = require('../models/Booking');
const ServiceProvider = require('../models/ServiceProvider');
const socketManager = require('../utils/socketManager');
const ServiceSeeker = require('../models/ServiceSeeker');
const mongoose = require('mongoose');
const { parsePagination } = require('../utils/pagination');
const { buildPagination } = require('../utils/dateRange');
const { getReviewSummary, recalcProviderRating } = require('../services/ratingService');
const { createNotification } = require('../services/notificationService');

/**
 * Create a new review
 * @route POST /api/reviews
 * @access Private (seeker only)
 */
const createReview = async (req, res) => {
  try {
    const { bookingId, rating, reviewText } = req.body;

    // Get seeker profile
    const seeker = await ServiceSeeker.findOne({ userId: req.user.id });
    if (!seeker) {
      return res.status(404).json({
        success: false,
        message: 'Seeker profile not found'
      });
    }

    // Validate booking
    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Check if booking belongs to this seeker
    if (booking.seekerId.toString() !== seeker._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to review this booking'
      });
    }

    // Check if booking is completed
    if (booking.status !== 'completed') {
      return res.status(400).json({
        success: false,
        message: 'Only completed services can be reviewed'
      });
    }

    // Check if review already exists for this booking
    const existingReview = await Review.findOne({ bookingId });
    if (existingReview) {
      return res.status(409).json({
        success: false,
        message: 'You have already reviewed this service'
      });
    }

    // Create review
    const review = new Review({
      bookingId,
      seekerId: seeker._id,
      providerId: booking.providerId,
      rating,
      reviewText
    });

    try {
      await review.save(); // unique index on bookingId guards against double submission
    } catch (saveErr) {
      if (saveErr && saveErr.code === 11000) {
        return res.status(409).json({ success: false, message: 'You have already reviewed this service' });
      }
      throw saveErr;
    }

    // Update booking status (targeted update: no full-document save / version conflict)
    await Booking.updateOne({ _id: booking._id }, { $set: { isReviewed: true } });

    // Recompute the provider rating from the reviews themselves (atomic, race free, ignores hidden reviews)
    await recalcProviderRating(booking.providerId);
    const provider = await ServiceProvider.findById(booking.providerId).select('userId');
    if (provider) {
      // Notify provider
      await createNotification({
        userId: provider.userId,
        title: 'New Review Received',
        message: `You received a ${rating}-star review from ${seeker.name}`,
        category: 'review',
        type: 'info',
        actionUrl: `/service-provider/reviews`,
        metadata: {
          reviewId: review._id,
          rating,
          seekerName: seeker.name
        }
      });

      // Socket event
      socketManager.emitToUser(provider.userId.toString(), 'review:new', {
        review: {
          id: review._id,
          rating,
          reviewText,
          seekerName: seeker.name
        }
      });
    }

    res.status(201).json({
      success: true,
      message: 'Review submitted successfully',
      data: review
    });

  } catch (error) {
    logger.error('Create review error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to submit review'
    });
  }
};

/**
 * Get reviews for a provider
 * @route GET /api/reviews/provider/:providerId
 * @access Public
 */
const getProviderReviews = async (req, res) => {
  try {
    const { providerId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(providerId)) {
      return res.status(400).json({ success: false, message: 'Invalid provider ID' });
    }
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 50 });

    const filter = { providerId, isHidden: { $ne: true } };
    const rating = parseInt(req.query.rating, 10);
    if (rating >= 1 && rating <= 5) filter.rating = rating;

    const [reviews, total, summary] = await Promise.all([
      Review.find(filter)
        .populate('seekerId', 'name profileImage')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Review.countDocuments(filter),
      getReviewSummary(providerId)
    ]);

    res.json({
      success: true,
      data: {
        reviews,
        summary,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          pages: Math.ceil(total / limit)
        }
      }
    });

  } catch (error) {
    logger.error('Get provider reviews error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch reviews'
    });
  }
};

/**
 * Get review for a specific booking
 * @route GET /api/reviews/booking/:bookingId
 * @access Private
 */
const getReviewByBooking = async (req, res) => {
  try {
    const { bookingId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    // Only the booking's seeker/provider (or an admin) may read its review
    if (req.user.role !== 'admin') {
      const [seeker, provider] = await Promise.all([
        ServiceSeeker.findOne({ userId: req.user.id }).select('_id').lean(),
        ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean()
      ]);
      // An empty $or is invalid in Mongo: a user with neither profile is simply not a participant
      const ownership = [
        ...(seeker ? [{ seekerId: seeker._id }] : []),
        ...(provider ? [{ providerId: provider._id }] : [])
      ];
      const participant = ownership.length ? await Booking.exists({ _id: bookingId, $or: ownership }) : null;
      if (!participant) {
        return res.status(403).json({ success: false, message: 'Not authorized to view this review' });
      }
    }

    const review = await Review.findOne({ bookingId }).lean();
    
    if (!review) {
      return res.status(404).json({
        success: false,
        message: 'Review not found'
      });
    }

    res.json({
      success: true,
      data: review
    });
  } catch (error) {
    logger.error('Get review by booking error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch review'
    });
  }
};

/**
 * Reviews of the logged-in provider with filters and summary
 * @route GET /api/reviews/mine
 * @access Private (provider only)
 * @query rating=1..5, needsReply=true|false, sort=newest|oldest|rating-high|rating-low, page, limit
 */
const getMyReviews = async (req, res) => {
  try {
    const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean();
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider profile not found' });
    }
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });

    const filter = { providerId: provider._id, isHidden: { $ne: true } };
    const rating = parseInt(req.query.rating, 10);
    if (rating >= 1 && rating <= 5) filter.rating = rating;
    if (req.query.needsReply === 'true') filter['providerReply.text'] = { $in: [null, ''] };
    else if (req.query.needsReply === 'false') filter['providerReply.text'] = { $nin: [null, ''] };

    const sorts = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      'rating-high': { rating: -1, createdAt: -1 },
      'rating-low': { rating: 1, createdAt: -1 }
    };
    const sort = sorts[req.query.sort] || sorts.newest;

    const [reviews, total, summary] = await Promise.all([
      Review.find(filter)
        .populate('seekerId', 'name profileImage')
        .populate('bookingId', 'bookingDate bookingTime')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      Review.countDocuments(filter),
      getReviewSummary(provider._id)
    ]);

    res.json({
      success: true,
      data: { reviews, summary, pagination: buildPagination(total, page, limit) }
    });
  } catch (error) {
    logger.error('Get my reviews error:', { error: error.message });
    res.status(500).json({ success: false, message: 'Failed to fetch reviews' });
  }
};

/**
 * Reply to a review
 * @route PATCH /api/reviews/:id/reply
 * @access Private (provider only)
 */
const replyToReview = async (req, res) => {
  try {
    const { id } = req.params;
    const { replyText } = req.body;

    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found'
      });
    }

    const review = await Review.findById(id);
    if (!review) {
      return res.status(404).json({
        success: false,
        message: 'Review not found'
      });
    }

    // Verify review belongs to this provider
    if (review.providerId.toString() !== provider._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to reply to this review'
      });
    }

    if (review.isHidden) {
      return res.status(400).json({ success: false, message: 'This review is not available' });
    }

    review.providerReply = {
      text: replyText,
      repliedAt: new Date()
    };
    review.isReadByProvider = true;
    await review.save();

    try {
      const seekerDoc = await ServiceSeeker.findById(review.seekerId).select('userId');
      if (seekerDoc) {
        await createNotification({
          userId: seekerDoc.userId,
          title: 'Provider Replied to Your Review',
          message: `${provider.businessName || 'The provider'} replied to your review`,
          category: 'review',
          type: 'info',
          actionUrl: '/user/bookings',
          metadata: { reviewId: review._id }
        });
      }
    } catch (_) {
      /* notification is best effort */
    }

    res.json({
      success: true,
      message: 'Reply submitted successfully',
      data: review
    });
  } catch (error) {
    logger.error('Reply to review error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to submit reply'
    });
  }
};

/**
 * Set reminder date for a review
 * @route PATCH /api/reviews/reminder/:bookingId
 * @access Private (seeker only)
 */
const setReviewReminder = async (req, res) => {
  try {
    const { bookingId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    const seeker = await ServiceSeeker.findOne({ userId: req.user.id }).select('_id').lean();
    if (!seeker) {
      return res.status(404).json({ success: false, message: 'Seeker profile not found' });
    }

    // Set reminder for 7 days later
    const reminderDate = new Date();
    reminderDate.setDate(reminderDate.getDate() + 7);

    // Ownership enforced in the query itself
    const booking = await Booking.findOneAndUpdate(
      { _id: bookingId, seekerId: seeker._id },
      { reviewReminderDate: reminderDate },
      { new: true }
    );
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    res.json({
      success: true,
      message: 'Reminder set successfully',
      data: { reminderDate: booking.reviewReminderDate }
    });
  } catch (error) {
    logger.error('Set review reminder error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to set reminder'
    });
  }
};

module.exports = {
  createReview,
  getProviderReviews,
  getMyReviews,
  getReviewByBooking,
  replyToReview,
  setReviewReminder
};
