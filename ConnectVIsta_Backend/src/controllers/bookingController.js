const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const ServiceSeeker = require('../models/ServiceSeeker');
const ServiceProvider = require('../models/ServiceProvider');
const ProviderService = require('../models/ProviderService');
const ProviderSchedule = require('../models/ProviderSchedule');
const paymentService = require('../services/paymentService');
const logger = require('../utils/logger');
const { parsePagination, escapeRegex } = require('../utils/pagination');
const { applyDateRange, buildPagination } = require('../utils/dateRange');
const { record, withHistory } = require('../utils/statusHistory');
const { createNotification } = require('../services/notificationService');
const { serviceInfoForProvider, attachService } = require('../services/bookingService');
const transactionalEmail = require('../services/transactionalEmail');
const socketManager = require('../utils/socketManager');
const Payment = require('../models/Payment');
const { ACTIVE_SLOT_STATUSES, normalizeTime, istDayKey, todayKeyIST, weekdayOfKey, istDayRange } = require('../utils/slots');

// Emits 'notification:new' (full document) to the recipient so the bell/badge update live;
// the booking:* socket events only carry a trimmed copy for page refreshes.
const notify = async (data) => (await createNotification(data)) || {};

const BOOKING_STATUSES = ['pending', 'accepted', 'rejected', 'confirmed', 'in-progress', 'completed', 'cancelled', 'disputed'];

/**
 * Validate a booking slot against provider working hours and existing bookings.
 * `slotDate` is the Asia/Kolkata day key (YYYY-MM-DD) and `time` a zero-padded HH:MM.
 * Returns an error message string, or null when the slot is bookable. The partial unique index on
 * Booking is the real guard against races; this gives a friendly early answer.
 * `excludeId` lets a reschedule ignore the booking being moved.
 */
const checkSlot = async ({ providerId, slotDate, time, excludeId }) => {
  const { start, end } = istDayRange(slotDate);
  const unpadded = time.replace(/^0/, '');
  const conflictQuery = {
    providerId,
    status: { $in: ACTIVE_SLOT_STATUSES },
    $or: [
      { slotDate, bookingTime: time },
      // legacy documents (no slotDate yet): same IST day, time written padded or unpadded
      { slotDate: { $exists: false }, bookingDate: { $gte: start, $lt: end }, bookingTime: { $in: [time, unpadded] } }
    ]
  };
  if (excludeId) conflictQuery._id = { $ne: excludeId };
  if (await Booking.findOne(conflictQuery).select('_id').lean()) {
    return 'This time slot is already booked';
  }

  const schedule = await ProviderSchedule.findOne({ providerId });
  if (schedule) {
    if (schedule.isAvailable === false) return 'Provider is not accepting bookings right now';
    const off = (schedule.timeOff || []).find((d) => d.date === slotDate);
    if (off) return `Provider is on leave on this date${off.reason ? ` (${off.reason})` : ''}`;
    const dayOfWeek = weekdayOfKey(slotDate);
    const daySchedule = schedule.weeklySchedule[dayOfWeek];
    if (daySchedule && !daySchedule.isAvailable) return `Provider is not available on ${dayOfWeek}s`;
    if (daySchedule) {
      const t = parseInt(time.replace(':', ''));
      const start = parseInt(daySchedule.startTime.replace(':', ''));
      const end = parseInt(daySchedule.endTime.replace(':', ''));
      if (t < start || t >= end) {
        return `Provider is only available between ${daySchedule.startTime} and ${daySchedule.endTime}`;
      }
    }
  }
  return null;
};

const SLOT_TAKEN = 'This time slot is already booked';

/**
 * A booking that ends (cancelled / rejected) after the customer already paid online must give the
 * money back: flag every captured payment of the booking so admins see it in
 * GET /api/admin/payments/refund-required. Never throws (the status change must not fail on this).
 */
const flagPaidBookingForRefund = async (booking, reason) => {
  try {
    if (booking.paymentStatus !== 'visiting-paid' && booking.paymentStatus !== 'paid') return;
    const res = await Payment.updateMany(
      { bookingId: booking._id, type: 'booking', status: 'success', refundStatus: { $ne: 'refunded' } },
      { $set: { refundRequired: true, refundReason: reason } }
    );
    if (res.modifiedCount) {
      logger.warn('Paid booking ended - refund required', { bookingId: String(booking._id), reason });
    }
  } catch (err) {
    logger.error('Could not flag booking payment for refund', { bookingId: String(booking._id), error: err.message });
  }
};

/**
 * Create a new booking request
 * @route POST /api/bookings
 * @access Private (seeker only)
 */
const createBooking = async (req, res) => {
  try {
    const {
      providerId,
      serviceId,
      bookingDate,
      bookingTime,
      priority,
      serviceAddress,
      additionalNote,
      contactPhone
    } = req.body;

    // Get seeker profile or create one if it doesn't exist
    let seeker = await ServiceSeeker.findOne({ userId: req.user.id });
    if (!seeker) {
      // Create a basic seeker profile
      seeker = new ServiceSeeker({
        userId: req.user.id,
        name: req.user.name || 'User',
        gender: 'other',
        address: {
          street: 'Not provided',
          city: 'Not provided',
          state: 'Not provided',
          pinCode: '000000'
        }
      });
      await seeker.save();
    }

    // Validate provider exists and is verified
    const provider = await ServiceProvider.findById(providerId);
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Service provider not found'
      });
    }

    if (!provider.isVerified) {
      return res.status(400).json({
        success: false,
        message: 'Provider is not verified'
      });
    }

    // Get provider's service details
    const providerService = await ProviderService.findOne({ providerId: providerId });
    if (!providerService || !providerService.isAvailable) {
      return res.status(400).json({
        success: false,
        message: 'Provider service not available'
      });
    }

    // Check if seeker already has an active booking for this service category
    if (serviceId) {
      const activeBookingInCategory = await Booking.findOne({
        seekerId: seeker._id,
        serviceId: serviceId,
        status: { $nin: ['completed', 'cancelled', 'rejected'] }
      });

      if (activeBookingInCategory) {
        return res.status(400).json({
          success: false,
          message: 'You already have an active booking for this service category. Please complete or cancel it before booking another.'
        });
      }
    }

    // Normalise the slot: IST calendar day + zero-padded HH:MM
    const bookingDateObj = new Date(bookingDate);
    const slotDate = istDayKey(bookingDateObj);
    const slotTime = normalizeTime(bookingTime);
    if (!slotDate || !slotTime) {
      return res.status(400).json({ success: false, message: 'Invalid booking date or time' });
    }

    // Validate booking date is not in the past (Indian calendar day)
    if (slotDate < todayKeyIST()) {
      return res.status(400).json({
        success: false,
        message: 'Booking date must be in the future'
      });
    }

    // Duplicate-slot and provider-schedule validation
    const slotError = await checkSlot({ providerId, slotDate, time: slotTime });
    if (slotError) {
      return res.status(400).json({ success: false, message: slotError });
    }

    // Calculate pricing
    const basePrice = providerService.minPrice || provider.startingPrice || 500;
    const visitingCharge = provider.startingPrice || 200; // Use provider's starting price as visiting fee
    const priorityMultiplier = priority === 'urgent' ? 1.5 : 1;
    const extraCharge = priority === 'urgent' ? basePrice * 0.5 : 0;
    
    // Platform fee calculation: 2% of visiting charge (for now)
    const platformFee = Math.round(visitingCharge * 0.02); 
    
    // Seeker pays visitingCharge upfront
    const totalPrice = Math.round(visitingCharge + platformFee); 

    // Build service address
    const finalAddress = serviceAddress || {
      sameAsSeeker: true,
      street: seeker.address?.street || '',
      city: seeker.address?.city || '',
      state: seeker.address?.state || '',
      pinCode: seeker.address?.pinCode || ''
    };

    const serviceInfo = await serviceInfoForProvider(provider._id);

    // Create booking
    const booking = new Booking({
      seekerId: seeker._id,
      providerId,
      serviceId: serviceId || new mongoose.Types.ObjectId(), // Use provided serviceId or generate new one
      serviceName: serviceInfo ? serviceInfo.name : undefined,
      serviceCategory: serviceInfo ? serviceInfo.category : undefined,
      bookingDate: bookingDateObj,
      slotDate,
      bookingTime: slotTime,
      priority: priority || 'normal',
      serviceAddress: finalAddress,
      additionalNote,
      basePrice,
      visitingCharge,
      extraCharge,
      platformFee,
      totalPrice,
      status: 'pending',
      paymentStatus: 'pending'
    });
    record(booking, 'pending', 'seeker', 'Booking requested');

    try {
      await booking.save();
    } catch (saveErr) {
      if (saveErr && saveErr.code === 11000) {
        return res.status(409).json({ success: false, message: SLOT_TAKEN });
      }
      throw saveErr;
    }

    // Create notification for provider
    const notification = await notify({
      userId: provider.userId,
      bookingId: booking._id,
      title: 'New Booking Request',
      message: `You have a new ${priority === 'urgent' ? 'URGENT ' : ''}booking request for ${bookingDateObj.toLocaleDateString()}`,
      category: 'booking',
      type: priority === 'urgent' ? 'warning' : 'info',
      actionUrl: `/service-provider/bookings`,
      metadata: {
        bookingId: booking._id,
        seekerName: seeker.name,
        bookingDate: bookingDate,
        bookingTime: slotTime,
        priority: priority
      }
    });

    // Emit socket event to provider
    socketManager.emitToUser(provider.userId.toString(), 'booking:new', {
      booking: {
        id: booking._id,
        seekerName: seeker.name,
        date: bookingDate,
        time: slotTime,
        priority: priority,
        totalPrice: totalPrice
      },
      notification: {
        id: notification._id,
        title: notification.title,
        message: notification.message
      }
    });

    // Populate booking for response
    const populatedBooking = await Booking.findById(booking._id)
      .populate('serviceId', 'name category icon')
      .populate({
        path: 'providerId',
        select: 'name businessName userId',
        populate: {
          path: 'userId',
          select: 'email'
        }
      })
      .populate({
        path: 'seekerId',
        select: 'name userId',
        populate: {
          path: 'userId',
          select: 'email'
        }
      });

    res.status(201).json({
      success: true,
      message: 'Booking request created successfully',
      data: (await attachService([withHistory(populatedBooking)]))[0]
    });

  } catch (error) {
    logger.error('Create booking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create booking'
    });
  }
};

/**
 * Shared list filters for seeker/provider booking lists.
 *   status   - one status, comma separated list, or 'all'
 *   from/to  - date range on bookingDate (set dateField=createdAt to filter on creation time)
 *   search   - booking id (24 hex) or counterpart name (case-insensitive)
 */
const buildListFilter = async (base, query, counterpart) => {
  const filter = { ...base };

  if (query.status && query.status !== 'all') {
    const statuses = String(query.status).split(',').map((x) => x.trim()).filter((x) => BOOKING_STATUSES.includes(x));
    if (statuses.length === 1) filter.status = statuses[0];
    else if (statuses.length > 1) filter.status = { $in: statuses };
  }

  applyDateRange(filter, query, query.dateField === 'createdAt' ? 'createdAt' : 'bookingDate');

  const search = typeof query.search === 'string' ? query.search.trim() : '';
  if (search) {
    const regex = { $regex: escapeRegex(search), $options: 'i' };
    const ors = [];
    if (/^[a-f\d]{24}$/i.test(search)) ors.push({ _id: search });
    const ids = await counterpart.model.find({ $or: counterpart.fields.map((f) => ({ [f]: regex })) }).select('_id').limit(200).lean();
    if (ids.length) ors.push({ [counterpart.key]: { $in: ids.map((d) => d._id) } });
    // no match at all -> force an empty result instead of ignoring the search
    filter.$or = ors.length ? ors : [{ _id: null }];
  }
  return filter;
};

/**
 * Get seeker's bookings
 * @route GET /api/bookings/seeker
 * @access Private (seeker only)
 */
const getSeekerBookings = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });

    const seeker = await ServiceSeeker.findOne({ userId: req.user.id });
    if (!seeker) {
      return res.status(404).json({
        success: false,
        message: 'Seeker profile not found'
      });
    }

    const query = await buildListFilter({ seekerId: seeker._id }, req.query, {
      model: ServiceProvider,
      fields: ['businessName', 'name'],
      key: 'providerId'
    });

    const [bookings, total] = await Promise.all([
      Booking.find(query)
        .populate('serviceId', 'name category icon')
        .populate('providerId', 'name businessName businessAddress rating')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Booking.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: {
        bookings: await attachService(bookings.map(withHistory)),
        pagination: buildPagination(total, page, limit)
      }
    });

  } catch (error) {
    logger.error('Get seeker bookings error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch bookings'
    });
  }
};

/**
 * Get provider's bookings
 * @route GET /api/bookings/provider
 * @access Private (provider only)
 */
const getProviderBookings = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });

    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found'
      });
    }

    const query = await buildListFilter({ providerId: provider._id }, req.query, {
      model: ServiceSeeker,
      fields: ['name'],
      key: 'seekerId'
    });

    const [bookings, total] = await Promise.all([
      Booking.find(query)
        .populate('serviceId', 'name category icon')
        .populate({
          path: 'seekerId',
          select: 'name address profileImage',
          populate: {
            path: 'userId',
            select: 'email phone'
          }
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Booking.countDocuments(query)
    ]);

    // Get stats
    const stats = await Booking.aggregate([
      { $match: { providerId: provider._id } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          revenue: { 
            $sum: { 
              $cond: [
                { $in: ['$paymentStatus', ['paid', 'fully-paid', 'visiting-paid']] }, 
                '$totalPrice', 
                0 
              ] 
            } 
          }
        }
      }
    ]);

    const statsMap = {
      total: 0,
      pending: 0,
      accepted: 0,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
      totalRevenue: 0
    };

    stats.forEach(s => {
      statsMap[s._id] = s.count;
      statsMap.total += s.count;
      statsMap.totalRevenue += s.revenue;
    });

    res.json({
      success: true,
      data: {
        bookings: await attachService(bookings.map(withHistory)),
        stats: statsMap,
        pagination: buildPagination(total, page, limit)
      }
    });

  } catch (error) {
    logger.error('Get provider bookings error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch bookings'
    });
  }
};

/**
 * Get single booking by ID
 * @route GET /api/bookings/:id
 * @access Private
 */
const getBookingById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid booking ID'
      });
    }

    const booking = await Booking.findById(id)
      .populate('serviceId', 'name category icon')
      .populate('providerId', 'name businessName businessAddress rating experienceYears')
      .populate({
        path: 'seekerId',
        select: 'name address profileImage',
        populate: {
          path: 'userId',
          select: 'email phone'
        }
      });

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Verify user has access to this booking
    const seeker = await ServiceSeeker.findOne({ userId: req.user.id });
    const provider = await ServiceProvider.findOne({ userId: req.user.id });

    // Populated refs can be null when the referenced profile was deleted
    const isSeekerOwner = !!(seeker && booking.seekerId && booking.seekerId._id.toString() === seeker._id.toString());
    const isProviderOwner = !!(provider && booking.providerId && booking.providerId._id.toString() === provider._id.toString());

    if (!isSeekerOwner && !isProviderOwner) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to view this booking'
      });
    }

    res.json({
      success: true,
      data: (await attachService([withHistory(booking)]))[0]
    });

  } catch (error) {
    logger.error('Get booking by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch booking'
    });
  }
};

/**
 * Accept a booking request
 * @route PATCH /api/bookings/:id/accept
 * @access Private (provider only)
 */
const acceptBooking = async (req, res) => {
  try {
    const { id } = req.params;

    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found'
      });
    }

    const booking = await Booking.findById(id)
      .populate('seekerId', 'name userId');

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Verify booking belongs to this provider
    if (booking.providerId.toString() !== provider._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this booking'
      });
    }

    // Verify booking is pending
    if (booking.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: `Cannot accept booking with status '${booking.status}'`
      });
    }

    // Verify provider is verified
    if (!provider.isVerified) {
      return res.status(403).json({
        success: false,
        message: 'Your account is not verified. You cannot accept bookings until verified by admin.'
      });
    }

    // Update booking status
    booking.status = 'accepted';
    record(booking, 'accepted', 'provider');
    booking.updatedAt = new Date();
    await booking.save();

    // Get seeker's user ID for notification
    const seekerDoc = await ServiceSeeker.findById(booking.seekerId._id);

    // Create notification for seeker
    const notification = await notify({
      userId: seekerDoc.userId,
      bookingId: booking._id,
      title: 'Booking Accepted',
      message: `Your booking for ${new Date(booking.bookingDate).toLocaleDateString()} has been accepted by ${provider.businessName}`,
      category: 'booking',
      type: 'success',
      actionUrl: `/user/bookings`,
      metadata: {
        bookingId: booking._id,
        providerName: provider.businessName,
        status: 'accepted'
      }
    });

    transactionalEmail.bookingConfirmed({
      userId: seekerDoc.userId,
      providerName: provider.businessName,
      date: new Date(booking.bookingDate).toISOString().slice(0, 10),
      time: booking.bookingTime,
      bookingId: booking._id
    });

    // Emit socket event to seeker
    socketManager.emitToUser(seekerDoc.userId.toString(), 'booking:accepted', {
      booking: {
        id: booking._id,
        status: 'accepted',
        providerName: provider.businessName,
        date: booking.bookingDate,
        time: booking.bookingTime
      },
      notification: {
        id: notification._id,
        title: notification.title,
        message: notification.message
      }
    });

    // Populate booking for response
    const populatedBooking = await Booking.findById(booking._id)
      .populate('serviceId', 'name category icon')
      .populate({
        path: 'providerId',
        select: 'name businessName userId',
        populate: {
          path: 'userId',
          select: 'email'
        }
      })
      .populate({
        path: 'seekerId',
        select: 'name userId',
        populate: {
          path: 'userId',
          select: 'email'
        }
      });

    res.json({
      success: true,
      message: 'Booking accepted successfully',
      data: (await attachService([withHistory(populatedBooking)]))[0]
    });

  } catch (error) {
    logger.error('Accept booking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to accept booking'
    });
  }
};

/**
 * Reject a booking request
 * @route PATCH /api/bookings/:id/reject
 * @access Private (provider only)
 */
const rejectBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found'
      });
    }

    const booking = await Booking.findById(id)
      .populate('seekerId', 'name userId');

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Verify booking belongs to this provider
    if (booking.providerId.toString() !== provider._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this booking'
      });
    }

    // Verify booking is pending
    if (booking.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: `Cannot reject booking with status '${booking.status}'`
      });
    }

    // Update booking status
    booking.status = 'rejected';
    booking.rejectionReason = reason || 'Provider declined the booking';
    record(booking, 'rejected', 'provider', booking.rejectionReason);
    booking.updatedAt = new Date();
    await booking.save();
    await flagPaidBookingForRefund(booking, 'Booking rejected by provider after online payment');

    // Get seeker's user ID for notification
    const seekerDoc = await ServiceSeeker.findById(booking.seekerId._id);

    // Create notification for seeker
    const notification = await notify({
      userId: seekerDoc.userId,
      bookingId: booking._id,
      title: 'Booking Rejected',
      message: `Your booking for ${new Date(booking.bookingDate).toLocaleDateString()} has been rejected${reason ? ': ' + reason : ''}`,
      category: 'booking',
      type: 'error',
      actionUrl: `/user/bookings`,
      metadata: {
        bookingId: booking._id,
        providerName: provider.businessName,
        status: 'rejected',
        reason: reason
      }
    });

    // Emit socket event to seeker
    socketManager.emitToUser(seekerDoc.userId.toString(), 'booking:rejected', {
      booking: {
        id: booking._id,
        status: 'rejected',
        providerName: provider.businessName,
        reason: reason
      },
      notification: {
        id: notification._id,
        title: notification.title,
        message: notification.message
      }
    });

    // Populate booking for response
    const populatedBooking = await Booking.findById(booking._id)
      .populate('serviceId', 'name category icon')
      .populate({
        path: 'providerId',
        select: 'name businessName userId',
        populate: {
          path: 'userId',
          select: 'email'
        }
      })
      .populate({
        path: 'seekerId',
        select: 'name userId',
        populate: {
          path: 'userId',
          select: 'email'
        }
      });

    res.json({
      success: true,
      message: 'Booking rejected',
      data: (await attachService([withHistory(populatedBooking)]))[0]
    });

  } catch (error) {
    logger.error('Reject booking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to reject booking'
    });
  }
};

/**
 * Cancel a booking
 * @route PATCH /api/bookings/:id/cancel
 * @access Private (seeker or provider)
 */
const cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const booking = await Booking.findById(id);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Check if booking can be cancelled
    if (['cancelled', 'completed', 'rejected'].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel booking with status '${booking.status}'`
      });
    }

    // Determine who is cancelling
    const seeker = await ServiceSeeker.findOne({ userId: req.user.id });
    const provider = await ServiceProvider.findOne({ userId: req.user.id });

    let cancelledBy;
    let notifyUserId;
    let notifyUserName;

    if (seeker && booking.seekerId.toString() === seeker._id.toString()) {
      cancelledBy = 'seeker';
      // Notify provider
      const providerDoc = await ServiceProvider.findById(booking.providerId);
      notifyUserId = providerDoc.userId;
      notifyUserName = seeker.name;
    } else if (provider && booking.providerId.toString() === provider._id.toString()) {
      cancelledBy = 'provider';
      // Notify seeker
      const seekerDoc = await ServiceSeeker.findById(booking.seekerId);
      notifyUserId = seekerDoc.userId;
      notifyUserName = provider.businessName;
    } else {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to cancel this booking'
      });
    }

    // Update booking
    booking.status = 'cancelled';
    booking.cancellationReason = reason || 'Booking cancelled';
    booking.cancelledBy = cancelledBy;
    record(booking, 'cancelled', cancelledBy, booking.cancellationReason);
    booking.updatedAt = new Date();
    await booking.save();
    await flagPaidBookingForRefund(booking, `Booking cancelled by ${cancelledBy} after online payment`);

    // Create notification
    const notification = await notify({
      userId: notifyUserId,
      bookingId: booking._id,
      title: 'Booking Cancelled',
      message: `Booking for ${new Date(booking.bookingDate).toLocaleDateString()} has been cancelled by ${cancelledBy === 'seeker' ? 'the customer' : 'the provider'}${reason ? ': ' + reason : ''}`,
      category: 'booking',
      type: 'warning',
      actionUrl: cancelledBy === 'seeker' ? '/service-provider/bookings' : '/user/bookings',
      metadata: {
        bookingId: booking._id,
        cancelledBy: cancelledBy,
        reason: reason
      }
    });

    // Emit socket event
    socketManager.emitToUser(notifyUserId.toString(), 'booking:cancelled', {
      booking: {
        id: booking._id,
        status: 'cancelled',
        cancelledBy: cancelledBy,
        reason: reason
      },
      notification: {
        id: notification._id,
        title: notification.title,
        message: notification.message
      }
    });

    // Populate booking for response
    const populatedBooking = await Booking.findById(booking._id)
      .populate('serviceId', 'name category icon')
      .populate({
        path: 'providerId',
        select: 'name businessName userId',
        populate: {
          path: 'userId',
          select: 'email'
        }
      })
      .populate({
        path: 'seekerId',
        select: 'name userId',
        populate: {
          path: 'userId',
          select: 'email'
        }
      });

    res.json({
      success: true,
      message: 'Booking cancelled successfully',
      data: (await attachService([withHistory(populatedBooking)]))[0]
    });

  } catch (error) {
    logger.error('Cancel booking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to cancel booking'
    });
  }
};

/**
 * Complete a booking
 * @route PATCH /api/bookings/:id/complete
 * @access Private (provider only)
 */
const completeBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { providerNotes } = req.body;

    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found'
      });
    }

    const booking = await Booking.findById(id);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Verify booking belongs to this provider
    if (booking.providerId.toString() !== provider._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this booking'
      });
    }

    // Check if booking can be completed
    if (!['accepted', 'confirmed', 'in-progress'].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot complete booking with status '${booking.status}'`
      });
    }

    // Update booking
    booking.status = 'completed';
    booking.completedAt = new Date();
    booking.providerNotes = providerNotes;
    record(booking, 'completed', 'provider', providerNotes);
    booking.updatedAt = new Date();
    await booking.save();

    // Get seeker's user ID for notification
    const seekerDoc = await ServiceSeeker.findById(booking.seekerId);

    // Create notification for seeker
    const notification = await notify({
      userId: seekerDoc.userId,
      bookingId: booking._id,
      title: 'Service Completed',
      message: `Your service for ${new Date(booking.bookingDate).toLocaleDateString()} has been marked as completed by ${provider.businessName}. Please provide your feedback.`,
      category: 'booking',
      type: 'success',
      actionUrl: `/user/bookings`,
      metadata: {
        bookingId: booking._id,
        providerName: provider.businessName,
        status: 'completed'
      }
    });

    // Emit socket event to seeker
    socketManager.emitToUser(seekerDoc.userId.toString(), 'booking:completed', {
      booking: {
        id: booking._id,
        status: 'completed',
        providerName: provider.businessName
      },
      notification: {
        id: notification._id,
        title: notification.title,
        message: notification.message
      }
    });

    res.json({
      success: true,
      message: 'Booking marked as completed',
      data: withHistory(booking)
    });

  } catch (error) {
    logger.error('Complete booking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to complete booking'
    });
  }
};

const populateForResponse = (q) =>
  q
    .populate('serviceId', 'name category icon')
    .populate({ path: 'providerId', select: 'name businessName userId', populate: { path: 'userId', select: 'email' } })
    .populate({ path: 'seekerId', select: 'name userId', populate: { path: 'userId', select: 'email' } });

const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

/**
 * Propose a new date/time for a booking.
 *  - pending booking  : the provider has not committed yet, so the new slot is applied immediately
 *                       (after slot validation) and the provider is notified.
 *  - accepted booking : a rescheduleRequest {status:'pending'} is stored; the provider must accept
 *                       or reject via PATCH /:id/reschedule/respond. Re-proposing replaces a pending request.
 * @route PATCH /api/bookings/:id/reschedule
 * @access Private (seeker owner only)
 */
const rescheduleBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { bookingDate, bookingTime, reason } = req.body;

    const seeker = await ServiceSeeker.findOne({ userId: req.user.id }).select('_id name');
    if (!seeker) {
      return res.status(404).json({ success: false, message: 'Seeker profile not found' });
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (booking.seekerId.toString() !== seeker._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to reschedule this booking' });
    }
    if (!['pending', 'accepted'].includes(booking.status)) {
      return res.status(400).json({ success: false, message: `Cannot reschedule a booking with status '${booking.status}'` });
    }

    const newDate = new Date(bookingDate);
    const newSlotDate = istDayKey(newDate);
    const newTime = normalizeTime(bookingTime);
    if (!newSlotDate || !newTime) {
      return res.status(400).json({ success: false, message: 'Invalid booking date or time' });
    }
    if (newSlotDate < todayKeyIST()) {
      return res.status(400).json({ success: false, message: 'New booking date must be in the future' });
    }
    const currentSlotDate = booking.slotDate || istDayKey(booking.bookingDate);
    if (newSlotDate === currentSlotDate && newTime === normalizeTime(booking.bookingTime)) {
      return res.status(400).json({ success: false, message: 'New slot is the same as the current one' });
    }

    const slotError = await checkSlot({ providerId: booking.providerId, slotDate: newSlotDate, time: newTime, excludeId: booking._id });
    if (slotError) {
      return res.status(400).json({ success: false, message: slotError });
    }

    const provider = await ServiceProvider.findById(booking.providerId).select('userId businessName');
    const applyNow = booking.status === 'pending';
    const previousDate = booking.bookingDate;
    const previousTime = booking.bookingTime;

    const requestDoc = {
      proposedDate: newDate,
      proposedTime: newTime,
      previousDate,
      previousTime,
      reason: reason || undefined,
      requestedAt: new Date()
    };

    if (applyNow) {
      booking.bookingDate = newDate;
      booking.slotDate = newSlotDate;
      booking.bookingTime = newTime;
      booking.rescheduleRequest = {
        ...requestDoc,
        status: 'accepted',
        respondedAt: new Date(),
        responseNote: 'Applied automatically (booking was still pending)'
      };
      record(booking, booking.status, 'seeker', `Rescheduled to ${newSlotDate} ${newTime}`);
    } else {
      booking.rescheduleRequest = { ...requestDoc, status: 'pending' };
      record(booking, booking.status, 'seeker', `Reschedule requested: ${newSlotDate} ${newTime}`);
    }
    booking.updatedAt = new Date();
    try {
      await booking.save();
    } catch (saveErr) {
      if (saveErr && saveErr.code === 11000) {
        return res.status(409).json({ success: false, message: SLOT_TAKEN });
      }
      throw saveErr;
    }

    if (provider) {
      const notification = await notify({
        userId: provider.userId,
        bookingId: booking._id,
        title: applyNow ? 'Booking Rescheduled' : 'Reschedule Requested',
        message: applyNow
          ? `${seeker.name || 'The customer'} moved a pending booking to ${newDate.toLocaleDateString()} at ${newTime}`
          : `${seeker.name || 'The customer'} asked to move an accepted booking to ${newDate.toLocaleDateString()} at ${newTime}`,
        category: 'booking',
        type: 'info',
        actionUrl: '/service-provider/bookings',
        metadata: { bookingId: booking._id, proposedDate: newDate, proposedTime: newTime, reason }
      });
      socketManager.emitToUser(provider.userId.toString(), 'booking:rescheduled', {
        booking: { id: booking._id, status: booking.status, date: newDate, time: newTime, previousDate, previousTime },
        rescheduleStatus: booking.rescheduleRequest.status,
        notification: { id: notification._id, title: notification.title, message: notification.message }
      });
    }

    const populated = await populateForResponse(Booking.findById(booking._id));
    res.json({
      success: true,
      message: applyNow ? 'Booking rescheduled' : 'Reschedule request sent to the provider',
      data: (await attachService([withHistory(populated)]))[0],
      rescheduleApplied: applyNow
    });
  } catch (error) {
    logger.error('Reschedule booking error:', { error: error.message });
    res.status(500).json({ success: false, message: 'Failed to reschedule booking' });
  }
};

/**
 * Provider accepts or rejects a pending reschedule request.
 * @route PATCH /api/bookings/:id/reschedule/respond
 * @access Private (provider owner only)
 */
const respondToReschedule = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, note } = req.body;

    const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('_id businessName');
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider profile not found' });
    }
    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (booking.providerId.toString() !== provider._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this booking' });
    }
    const request = booking.rescheduleRequest;
    if (!request || request.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'No pending reschedule request for this booking' });
    }
    if (!['pending', 'accepted'].includes(booking.status)) {
      return res.status(400).json({ success: false, message: `Cannot reschedule a booking with status '${booking.status}'` });
    }

    if (action === 'accept') {
      // Re-validate: the slot may have been taken since the request was made
      const proposedSlotDate = istDayKey(request.proposedDate);
      const proposedTime = normalizeTime(request.proposedTime);
      const slotError = await checkSlot({
        providerId: booking.providerId,
        slotDate: proposedSlotDate,
        time: proposedTime,
        excludeId: booking._id
      });
      if (slotError) {
        return res.status(409).json({ success: false, message: slotError });
      }
      booking.bookingDate = request.proposedDate;
      booking.slotDate = proposedSlotDate;
      booking.bookingTime = proposedTime;
      request.status = 'accepted';
    } else {
      request.status = 'rejected';
    }
    request.respondedAt = new Date();
    request.responseNote = note || undefined;
    booking.markModified('rescheduleRequest');
    record(
      booking,
      booking.status,
      'provider',
      action === 'accept'
        ? `Reschedule accepted: ${dayKey(booking.bookingDate)} ${booking.bookingTime}`
        : `Reschedule rejected${note ? ': ' + note : ''}`
    );
    booking.updatedAt = new Date();
    try {
      await booking.save();
    } catch (saveErr) {
      if (saveErr && saveErr.code === 11000) {
        return res.status(409).json({ success: false, message: SLOT_TAKEN });
      }
      throw saveErr;
    }

    const seekerDoc = await ServiceSeeker.findById(booking.seekerId).select('userId');
    if (seekerDoc) {
      const accepted = action === 'accept';
      const notification = await notify({
        userId: seekerDoc.userId,
        bookingId: booking._id,
        title: accepted ? 'Reschedule Accepted' : 'Reschedule Declined',
        message: accepted
          ? `${provider.businessName} accepted your new time: ${new Date(booking.bookingDate).toLocaleDateString()} at ${booking.bookingTime}`
          : `${provider.businessName} could not accept the new time${note ? ': ' + note : ''}. Your original booking is unchanged.`,
        category: 'booking',
        type: accepted ? 'success' : 'warning',
        actionUrl: '/user/bookings',
        metadata: { bookingId: booking._id, action }
      });
      socketManager.emitToUser(seekerDoc.userId.toString(), accepted ? 'booking:reschedule-accepted' : 'booking:reschedule-rejected', {
        booking: { id: booking._id, status: booking.status, date: booking.bookingDate, time: booking.bookingTime },
        notification: { id: notification._id, title: notification.title, message: notification.message }
      });
    }

    const populated = await populateForResponse(Booking.findById(booking._id));
    res.json({
      success: true,
      message: action === 'accept' ? 'Reschedule accepted' : 'Reschedule rejected',
      data: (await attachService([withHistory(populated)]))[0]
    });
  } catch (error) {
    logger.error('Respond to reschedule error:', { error: error.message });
    res.status(500).json({ success: false, message: 'Failed to respond to reschedule request' });
  }
};

/**
 * Start work on an accepted booking (accepted/confirmed -> in-progress)
 * @route PATCH /api/bookings/:id/start
 * @access Private (provider owner only)
 */
const startBooking = async (req, res) => {
  try {
    const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('_id businessName');
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider profile not found' });
    }
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    if (booking.providerId.toString() !== provider._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this booking' });
    }
    if (!['accepted', 'confirmed'].includes(booking.status)) {
      return res.status(400).json({ success: false, message: `Cannot start booking with status '${booking.status}'` });
    }
    // Work starts at the current slot: an unanswered reschedule proposal can no longer be honoured
    if (booking.rescheduleRequest && booking.rescheduleRequest.status === 'pending') {
      booking.rescheduleRequest.status = 'rejected';
      booking.rescheduleRequest.respondedAt = new Date();
      booking.rescheduleRequest.responseNote = 'Closed automatically: work started on the original slot';
      booking.markModified('rescheduleRequest');
    }
    booking.status = 'in-progress';
    record(booking, 'in-progress', 'provider');
    booking.updatedAt = new Date();
    await booking.save();

    const seekerDoc = await ServiceSeeker.findById(booking.seekerId).select('userId');
    if (seekerDoc) {
      const notification = await notify({
        userId: seekerDoc.userId,
        bookingId: booking._id,
        title: 'Service Started',
        message: `${provider.businessName} has started working on your booking`,
        category: 'booking',
        type: 'info',
        actionUrl: '/user/bookings',
        metadata: { bookingId: booking._id, status: 'in-progress' }
      });
      socketManager.emitToUser(seekerDoc.userId.toString(), 'booking:started', {
        booking: { id: booking._id, status: 'in-progress', providerName: provider.businessName },
        notification: { id: notification._id, title: notification.title, message: notification.message }
      });
    }

    res.json({ success: true, message: 'Booking marked as in progress', data: withHistory(booking) });
  } catch (error) {
    logger.error('Start booking error:', { error: error.message });
    res.status(500).json({ success: false, message: 'Failed to start booking' });
  }
};

/**
 * Create Razorpay order for booking visiting charge
 * @route POST /api/bookings/:id/create-payment-order
 * @access Private (seeker only)
 */
const createBookingPaymentOrder = async (req, res) => {
  try {
    const { id } = req.params;

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    const seeker = await ServiceSeeker.findOne({ userId: req.user.id }).select('_id');
    if (!seeker || booking.seekerId.toString() !== seeker._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    if (booking.paymentStatus !== 'pending') {
      return res.status(400).json({ success: false, message: 'Payment already processed for this booking' });
    }
    if (['cancelled', 'rejected', 'completed'].includes(booking.status)) {
      return res.status(400).json({ success: false, message: `Cannot pay for a ${booking.status} booking` });
    }

    // Reuse a recent open order for the same amount (double clicks / page reloads), like invoices
    const recent = await Payment.findOne({
      userId: req.user.id,
      type: 'booking',
      bookingId: booking._id,
      status: 'pending',
      amount: booking.totalPrice,
      razorpayOrderId: { $exists: true },
      createdAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) }
    }).sort({ createdAt: -1 });
    if (recent) {
      return res.json({
        success: true,
        data: {
          orderId: recent.razorpayOrderId,
          amount: booking.totalPrice,
          currency: 'INR',
          keyId: process.env.RAZORPAY_KEY_ID,
          bookingId: id
        }
      });
    }

    const order = await paymentService.createOrder({
      userId: req.user.id,
      type: 'booking',
      amount: booking.totalPrice,
      receipt: `bk_${id.slice(-12)}_${Date.now().toString(36)}`,
      notes: { bookingId: id, seekerId: seeker._id.toString() },
      bookingId: booking._id
    });

    res.json({
      success: true,
      data: {
        orderId: order.id,
        amount: booking.totalPrice,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID,
        bookingId: id
      }
    });
  } catch (error) {
    logger.error('Create booking payment order error', { error: error.message });
    res.status(500).json({ success: false, message: 'Could not create payment order' });
  }
};

/**
 * Verify Razorpay payment and update booking payment status.
 * Idempotent: repeating the call with the same payment returns the same success response.
 * @route POST /api/bookings/:id/verify-payment
 * @access Private (seeker only)
 */
const verifyBookingPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    const booking = await Booking.findById(id).select('seekerId paymentStatus');
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    const seeker = await ServiceSeeker.findOne({ userId: req.user.id }).select('_id');
    if (!seeker || booking.seekerId.toString() !== seeker._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const outcome = await paymentService.verifyAndFulfil({
      userId: req.user.id,
      type: 'booking',
      bookingId: booking._id,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    });
    if (outcome.error) {
      return res.status(outcome.error.status).json({ success: false, message: outcome.error.message });
    }

    if (outcome.payment && outcome.payment.refundRequired) {
      return res.status(409).json({
        success: false,
        message: 'This booking can no longer accept payment. Your payment has been flagged and will be refunded.',
        data: { bookingId: id, refundRequired: true, razorpayPaymentId: outcome.payment.razorpayPaymentId }
      });
    }

    res.json({
      success: true,
      message: outcome.alreadyProcessed ? 'Payment already verified' : 'Payment verified successfully',
      data: { bookingId: id, paymentStatus: 'visiting-paid', razorpayPaymentId: outcome.payment.razorpayPaymentId }
    });
  } catch (error) {
    logger.error('Verify booking payment error', { error: error.message });
    res.status(500).json({ success: false, message: 'Payment verification failed' });
  }
};

module.exports = {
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
};
