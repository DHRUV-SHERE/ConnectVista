const { escapeRegex, parsePagination } = require('../utils/pagination');
const { applyDateRange, buildPagination } = require('../utils/dateRange');
const { notifyAdmins } = require('../services/notificationService');
const ProviderSupportRequest = require('../models/ProviderSupportRequest');
const ServiceProvider = require('../models/ServiceProvider');
const ServiceSeeker = require('../models/ServiceSeeker');
const { createNotification } = require('../services/notificationService');

// The caller's own tickets: provider tickets are keyed by providerId (legacy), all new ones also by requesterUserId
const ownFilter = async (req) => {
  const or = [{ requesterUserId: req.user.id }];
  if (req.user.role === 'provider') {
    const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean();
    if (provider) or.push({ providerId: provider._id });
  }
  return { $or: or };
};
const catchAsync = require('../utils/catchAsync');

/**
 * Create support request (Provider only)
 */
exports.createSupportRequest = catchAsync(async (req, res) => {
  const { title, description, category, priority, attachments } = req.body;
  const userId = req.user.id;

  const isSeeker = req.user.role === 'seeker';
  const provider = isSeeker ? null : await ServiceProvider.findOne({ userId });
  const seeker = isSeeker ? await ServiceSeeker.findOne({ userId }).select('name').lean() : null;

  if (!provider && !seeker) {
    return res.status(404).json({
      success: false,
      message: 'Profile not found. Please complete your profile first.'
    });
  }
  const requesterName = provider ? (provider.businessName || provider.name) : seeker.name;

  // Validation
  if (!title || !description) {
    return res.status(400).json({
      success: false,
      message: 'Title and description are required'
    });
  }

  const supportRequest = await ProviderSupportRequest.create({
    providerId: provider ? provider._id : undefined,
    requesterUserId: userId,
    requesterRole: isSeeker ? 'seeker' : 'provider',
    requesterName,
    title,
    description,
    category: category || 'other',
    priority: priority || 'medium',
    attachments: attachments || []
  });

  notifyAdmins({
    title: 'New Support Ticket',
    message: `${requesterName || (isSeeker ? 'A customer' : 'A provider')}: ${String(title).slice(0, 100)}`,
    type: priority === 'urgent' || priority === 'high' ? 'warning' : 'info',
    actionUrl: '/admin/support',
    metadata: { kind: 'support', requestId: supportRequest._id, priority: supportRequest.priority }
  });

  res.status(201).json({
    success: true,
    message: 'Support request created successfully. Our team will get back to you soon!',
    data: supportRequest
  });
});

/**
 * Get provider's support requests (Provider - own requests, Admin - all)
 */
exports.getProviderSupportRequests = catchAsync(async (req, res) => {
  const { page = 1, limit = 10, status, category, priority } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const userId = req.user.id;

  // Build filter (own tickets only)
  const filter = await ownFilter(req);

  if (status) {
    filter.status = status;
  }
  if (category) {
    filter.category = category;
  }
  if (priority) {
    filter.priority = priority;
  }

  const total = await ProviderSupportRequest.countDocuments(filter);
  const requests = await ProviderSupportRequest.find(filter)
    .populate('providerId', 'name businessName')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit));

  res.status(200).json({
    success: true,
    data: requests,
    pagination: {
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(total / parseInt(limit))
    }
  });
});

/**
 * Get all support requests (Admin only)
 */
exports.getAllSupportRequests = catchAsync(async (req, res) => {
  const { status, category, priority, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });

  // Build filter
  const filter = {};
  applyDateRange(filter, req.query, 'createdAt');

  if (status) {
    filter.status = status;
  }
  if (category) {
    filter.category = category;
  }
  if (priority) {
    filter.priority = priority;
  }
  if (search) {
    // also match the provider's business/owner name
    const providers = await ServiceProvider.find({
      $or: [
        { businessName: { $regex: escapeRegex(search), $options: 'i' } },
        { name: { $regex: escapeRegex(search), $options: 'i' } }
      ]
    }).select('_id').limit(200).lean();
    filter.$or = [
      { title: { $regex: escapeRegex(search), $options: 'i' } },
      { description: { $regex: escapeRegex(search), $options: 'i' } },
      { requesterName: { $regex: escapeRegex(search), $options: 'i' } },
      ...(providers.length ? [{ providerId: { $in: providers.map((p) => p._id) } }] : [])
    ];
  }

  const total = await ProviderSupportRequest.countDocuments(filter);
  const requests = await ProviderSupportRequest.find(filter)
    .populate('providerId', 'name businessName email')
    .populate('requesterUserId', 'email')
    .sort({ priority: 1, createdAt: -1 })
    .skip(skip)
    .limit(limit);

  res.status(200).json({
    success: true,
    data: requests,
    pagination: buildPagination(total, page, limit)
  });
});

/**
 * Get single support request by ID
 */
exports.getSupportRequestById = catchAsync(async (req, res) => {
  const request = await ProviderSupportRequest.findById(req.params.id)
    .populate('providerId', 'name businessName email')
    .populate('requesterUserId', 'email');

  if (!request) {
    return res.status(404).json({
      success: false,
      message: 'Support request not found'
    });
  }

  // Providers may only read their own tickets (admins can read all)
  if (req.user.role !== 'admin') {
    const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean();
    const ownerId = request.providerId?._id || request.providerId;
    const ownsByProvider = provider && ownerId && ownerId.toString() === provider._id.toString();
    const ownsByUser = request.requesterUserId && String(request.requesterUserId._id || request.requesterUserId) === req.user.id;
    if (!ownsByProvider && !ownsByUser) {
      return res.status(404).json({ success: false, message: 'Support request not found' });
    }
  }

  res.status(200).json({
    success: true,
    data: request
  });
});

/**
 * Update support request status and admin notes (Admin only)
 */
exports.updateSupportRequest = catchAsync(async (req, res) => {
  const { status, adminNotes } = req.body;

  const request = await ProviderSupportRequest.findById(req.params.id);

  if (!request) {
    return res.status(404).json({
      success: false,
      message: 'Support request not found'
    });
  }

  const previousStatus = request.status;
  const previousNotes = request.adminNotes;
  if (status && ['open', 'in-progress', 'resolved', 'closed'].includes(status)) {
    request.status = status;
  }

  if (adminNotes !== undefined) {
    request.adminNotes = adminNotes;
  }

  const statusChanged = request.status !== previousStatus;
  const noteChanged = !!request.adminNotes && request.adminNotes !== previousNotes;
  await request.save();

  // the requester must learn about the admin's reply / resolution
  if (statusChanged || noteChanged) {
    let ownerUserId = request.requesterUserId;
    if (!ownerUserId && request.providerId) {
      ownerUserId = (await ServiceProvider.findById(request.providerId).select('userId').lean())?.userId;
    }
    if (ownerUserId) {
      await createNotification({
        userId: ownerUserId,
        title: statusChanged ? `Support ticket ${request.status}` : 'New reply on your support ticket',
        message: noteChanged
          ? String(request.adminNotes).slice(0, 200)
          : `Your ticket "${String(request.title).slice(0, 60)}" is now ${request.status}.`,
        category: 'system',
        type: request.status === 'resolved' || request.status === 'closed' ? 'success' : 'info',
        actionUrl: request.requesterRole === 'seeker' ? '/user/support' : '/service-provider/support-requests',
        metadata: { kind: 'support', requestId: request._id }
      });
    }
  }

  res.status(200).json({
    success: true,
    message: 'Support request updated successfully',
    data: request
  });
});

/**
 * Withdraw own support request (requester only; not while an admin is working on it)
 * @route DELETE /api/support/my-requests/:id
 */
exports.deleteMyRequest = catchAsync(async (req, res) => {
  const own = await ownFilter(req);
  const request = await ProviderSupportRequest.findOne({ _id: req.params.id, ...own });
  if (!request) return res.status(404).json({ success: false, message: 'Support request not found' });
  if (request.status === 'in-progress') {
    return res.status(409).json({ success: false, message: 'Our team is already working on this request' });
  }
  await request.deleteOne();
  res.json({ success: true, message: 'Support request withdrawn' });
});

/**
 * Delete support request
 */
exports.deleteSupportRequest = catchAsync(async (req, res) => {
  const request = await ProviderSupportRequest.findByIdAndDelete(req.params.id);

  if (!request) {
    return res.status(404).json({
      success: false,
      message: 'Support request not found'
    });
  }

  res.status(200).json({
    success: true,
    message: 'Support request deleted successfully'
  });
});

/**
 * Get support request statistics (Admin only)
 */
exports.getSupportStats = catchAsync(async (req, res) => {
  const stats = await ProviderSupportRequest.aggregate([
    {
      $facet: {
        byStatus: [
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 }
            }
          }
        ],
        byCategory: [
          {
            $group: {
              _id: '$category',
              count: { $sum: 1 }
            }
          }
        ],
        byPriority: [
          {
            $group: {
              _id: '$priority',
              count: { $sum: 1 }
            }
          }
        ]
      }
    }
  ]);

  const total = await ProviderSupportRequest.countDocuments();

  res.status(200).json({
    success: true,
    data: {
      total,
      ...stats[0]
    }
  });
});
