const express = require('express');
const {
  createBooking,
  getSeekerBookings,
  getProviderBookings,
  getBookingById,
  acceptBooking,
  rejectBooking,
  cancelBooking,
  completeBooking,
  rescheduleBooking,
  respondToReschedule,
  startBooking,
  createBookingPaymentOrder,
  verifyBookingPayment
} = require('../controllers/bookingController');
const { getProviderAnalytics } = require('../controllers/analyticsController');
const auth = require('../middleware/auth');
const { validate, validateParams, schemas } = require('../middleware/validate');
const { paymentLimiter } = require('../middleware/security');

const router = express.Router();

/**
 * @route   POST /api/bookings
 * @desc    Create a new booking request
 * @access  Private (seeker only)
 */
router.post('/', auth(['seeker']), validate(schemas.createBooking), createBooking);

/**
 * @route   GET /api/bookings/seeker
 * @desc    Get seeker's booking history
 * @access  Private (seeker only)
 * @query   status - Filter by status (optional)
 * @query   page - Page number for pagination
 * @query   limit - Results per page
 */
router.get('/seeker', auth(['seeker']), getSeekerBookings);

/**
 * @route   GET /api/bookings/provider
 * @desc    Get provider's booking requests
 * @access  Private (provider only)
 * @query   status - Filter by status (optional)
 * @query   page - Page number for pagination
 * @query   limit - Results per page
 */
router.get('/provider', auth(['provider']), getProviderBookings);

/**
 * @route   GET /api/bookings/provider/analytics
 * @desc    Aggregated earnings, funnel, top services, repeat customers, response time (cached 60s)
 * @access  Private (provider only)
 * @query   from, to (YYYY-MM-DD, default last 30 days, max 366 days), granularity=day|week|month
 */
router.get('/provider/analytics', auth(['provider']), getProviderAnalytics);

/**
 * @route   GET /api/bookings/:id
 * @desc    Get single booking by ID
 * @access  Private (booking owner - seeker or provider)
 */
router.get('/:id', validateParams(['id']), auth(), getBookingById);

/**
 * @route   PATCH /api/bookings/:id/accept
 * @desc    Accept a pending booking
 * @access  Private (provider only)
 */
router.patch('/:id/accept', validateParams(['id']), auth(['provider']), acceptBooking);

/**
 * @route   PATCH /api/bookings/:id/start
 * @desc    Start work (accepted/confirmed -> in-progress)
 * @access  Private (provider only)
 */
router.patch('/:id/start', validateParams(['id']), auth(['provider']), startBooking);

/**
 * @route   PATCH /api/bookings/:id/reschedule
 * @desc    Seeker proposes a new date/time (pending: applied directly; accepted: needs provider response)
 * @access  Private (seeker owner only)
 * @body    bookingDate (ISO), bookingTime (HH:MM), reason (optional)
 */
router.patch('/:id/reschedule', validateParams(['id']), auth(['seeker']), validate(schemas.reschedule), rescheduleBooking);

/**
 * @route   PATCH /api/bookings/:id/reschedule/respond
 * @desc    Provider accepts/rejects a pending reschedule request
 * @access  Private (provider owner only)
 * @body    action: accept|reject, note (optional)
 */
router.patch('/:id/reschedule/respond', validateParams(['id']), auth(['provider']), validate(schemas.rescheduleRespond), respondToReschedule);

/**
 * @route   PATCH /api/bookings/:id/reject
 * @desc    Reject a pending booking
 * @access  Private (provider only)
 * @body    reason - Optional rejection reason
 */
router.patch('/:id/reject', validateParams(['id']), auth(['provider']), validate(schemas.reason), rejectBooking);

/**
 * @route   PATCH /api/bookings/:id/cancel
 * @desc    Cancel a booking
 * @access  Private (seeker or provider - booking owner)
 * @body    reason - Optional cancellation reason
 */
router.patch('/:id/cancel', validateParams(['id']), auth(), validate(schemas.reason), cancelBooking);

/**
 * @route   PATCH /api/bookings/:id/complete
 * @desc    Complete a booking
 * @access  Private (provider only)
 * @body    providerNotes - Optional completion notes
 */
router.patch('/:id/complete', validateParams(['id']), auth(['provider']), validate(schemas.completeBooking), completeBooking);

/**
 * @route   POST /api/bookings/:id/create-payment-order
 * @desc    Create Razorpay order for booking visiting charge
 * @access  Private (seeker only)
 */
router.post('/:id/create-payment-order', paymentLimiter, validateParams(['id']), auth(['seeker']), createBookingPaymentOrder);

/**
 * @route   POST /api/bookings/:id/verify-payment
 * @desc    Verify Razorpay payment and update booking payment status
 * @access  Private (seeker only)
 */
router.post('/:id/verify-payment', paymentLimiter, validateParams(['id']), auth(['seeker']), validate(schemas.razorpayVerify), verifyBookingPayment);

module.exports = router;
