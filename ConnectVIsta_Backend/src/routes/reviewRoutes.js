const express = require('express');
const {
  createReview,
  getProviderReviews,
  getMyReviews,
  getReviewByBooking,
  replyToReview,
  setReviewReminder
} = require('../controllers/reviewController');
const auth = require('../middleware/auth');
const { validate, validateParams, schemas } = require('../middleware/validate');

const router = express.Router();

/**
 * @route   POST /api/reviews
 * @desc    Create a new review
 * @access  Private (seeker only)
 */
router.post('/', auth(['seeker']), validate(schemas.createReview), createReview);

/**
 * @route   GET /api/reviews/mine
 * @desc    Logged-in provider's reviews with filters + summary {average,total,distribution,responseRate,needsReplyCount}
 * @access  Private (provider only)
 * @query   rating, needsReply (true|false), sort (newest|oldest|rating-high|rating-low), page, limit (max 100)
 */
router.get('/mine', auth(['provider']), getMyReviews);

/**
 * @route   GET /api/reviews/provider/:providerId
 * @desc    Get reviews for a provider
 * @access  Public
 */
router.get('/provider/:providerId', validateParams(['providerId']), getProviderReviews);

/**
 * @route   GET /api/reviews/booking/:bookingId
 * @desc    Get review for a specific booking
 * @access  Private
 */
router.get('/booking/:bookingId', auth(), getReviewByBooking);

/**
 * @route   PATCH /api/reviews/:id/reply
 * @desc    Reply to a review
 * @access  Private (provider only)
 */
router.patch('/:id/reply', validateParams(['id']), auth(['provider']), validate(schemas.reviewReply), replyToReview);

/**
 * @route   PATCH /api/reviews/reminder/:bookingId
 * @desc    Set reminder for a review
 * @access  Private (seeker only)
 */
router.patch('/reminder/:bookingId', auth(['seeker']), setReviewReminder);

module.exports = router;
