const logger = require('../utils/logger');
const { escapeRegex, parsePagination } = require('../utils/pagination');
const ServiceProvider = require('../models/ServiceProvider');
const ProviderService = require('../models/ProviderService');
const ProviderSchedule = require('../models/ProviderSchedule');
const Service = require('../models/Service');
const User = require('../models/User');
const geocodingService = require('../services/geocodingService');

// Adds flat latitude/longitude next to the GeoJSON [lng, lat] pair (null when unset or placeholder 0,0)
const withLatLng = (doc) => {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const c = obj.businessAddress && obj.businessAddress.coordinates && obj.businessAddress.coordinates.coordinates;
  const valid = Array.isArray(c) && c.length === 2 && !(c[0] === 0 && c[1] === 0);
  obj.latitude = valid ? c[1] : null;
  obj.longitude = valid ? c[0] : null;
  return obj;
};

// Get provider profile
const getProviderProfile = async (req, res) => {
  try {
    logger.debug('=== GET PROVIDER PROFILE ===');
    logger.debug('User ID:', req.user.id);

    // Find provider
    const provider = await ServiceProvider.findOne({ userId: req.user.id });

    if (!provider) {
      return res.status(200).json({
        success: true,
        data: {
          provider: null,
          services: [],
          schedule: null,
          message: 'No profile found. Please create one.'
        }
      });
    }

    // Find provider services
    const providerService = await ProviderService.findOne({ providerId: provider._id });

    // Find provider schedule
    const providerSchedule = await ProviderSchedule.findOne({ providerId: provider._id });

    res.json({
      success: true,
      data: {
        provider: withLatLng(provider),
        services: providerService ? [providerService] : [],
        schedule: providerSchedule
      }
    });

  } catch (error) {
    logger.error('Get provider profile error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch provider profile'
    });
  }
};

const updateProviderProfile = async (req, res) => {
  try {
    logger.debug('=== UPDATE PROVIDER PROFILE ===');
    logger.debug('User ID:', req.user.id);
    logger.debug('Update data:', req.body);

    const {
      businessName,
      description,
      businessAddress,
      experienceYears,
      languages,
      startingPrice,
      emergencyCharge,
      extraChargeNote,
      service,
      subServices,
      customService,
      services,
      schedule
    } = req.body;

    // Check if provider exists or create new one
    let provider = await ServiceProvider.findOne({ userId: req.user.id });

    // Handle coordinates - only geocode if not already provided
    let coordinates = null;
    
    // If coordinates are already provided in the request (from frontend), use them directly
    if (businessAddress && businessAddress.coordinates && businessAddress.coordinates.coordinates) {
      coordinates = {
        type: 'Point',
        coordinates: businessAddress.coordinates.coordinates
      };
      logger.debug('Using provided coordinates:', coordinates);
    } 
    // If provider exists and has valid coordinates, keep them
    else if (provider && provider.businessAddress && provider.businessAddress.coordinates && 
             Array.isArray(provider.businessAddress.coordinates)) {
      coordinates = {
        type: 'Point',
        coordinates: provider.businessAddress.coordinates
      };
      logger.debug('Keeping existing coordinates:', coordinates);
    }
    // Only geocode if creating new profile AND no coordinates provided
    else if (businessAddress && !provider && businessAddress.city && businessAddress.state && businessAddress.pinCode) {
      try {
        coordinates = await geocodingService.getCoordinatesFromAddress(businessAddress);
        logger.debug('Geocoded coordinates:', coordinates);
      } catch (geocodeError) {
        logger.warn('Geocoding failed during initial profile creation:', geocodeError.message);
        // Allow profile creation with default [0,0] - don't block signup
        coordinates = { type: 'Point', coordinates: [0, 0] };
      }
    }

    if (!provider) {
      // Create new provider profile
      provider = new ServiceProvider({
        userId: req.user.id,
        name: req.user.name || 'Provider',
        businessName: businessName || 'My Business',
        description: description || '',
        experienceYears: experienceYears || 0,
        businessAddress: {
          ...(businessAddress || {
            street: '',
            city: '',
            state: '',
            pinCode: ''
          }),
          coordinates: coordinates
        },
        languages: languages || [],
        startingPrice: startingPrice || 50,
        emergencyCharge: emergencyCharge || 0,
        extraChargeNote: extraChargeNote || '',
        isVerified: false,
        verificationStatus: 'pending'
      });
    } else {
      // Update existing provider
      if (businessName) provider.businessName = businessName;
      if (description) provider.description = description;
      if (experienceYears !== undefined) provider.experienceYears = experienceYears;
      if (startingPrice !== undefined) provider.startingPrice = startingPrice;
      if (emergencyCharge !== undefined) provider.emergencyCharge = emergencyCharge;
      if (extraChargeNote !== undefined) provider.extraChargeNote = extraChargeNote;

      if (languages && Array.isArray(languages)) {
        provider.languages = languages.filter(lang => lang.trim() !== '');
      }

      // Update address with geocoded coordinates
      if (businessAddress) {
        provider.businessAddress = {
          ...provider.businessAddress,
          ...businessAddress,
          coordinates: coordinates
        };
      }
    }

    // Handle service selection update
    if (service) {
      provider.service = {
        name: service.name || '',
        category: service.category || '',
        serviceId: service.serviceId || null
      };
    }

    // Handle subServices update
    if (subServices && Array.isArray(subServices)) {
      provider.subServices = subServices.map(sub => ({
        name: sub.name || sub,
        serviceId: sub.serviceId || null
      }));
    }

    // Handle custom service update
    if (customService) {
      provider.customService = {
        isCustom: customService.isCustom || false,
        customCategory: customService.customCategory || '',
        customSubServices: customService.customSubServices || []
      };
    }

    await provider.save();
    logger.debug('Provider profile saved:', provider);

    // Update services if provided
    if (services && Array.isArray(services)) {
      // Remove existing services
      await ProviderService.deleteMany({ providerId: provider._id });

      // Add new services
      const servicePromises = services.map(async (service) => {
        if (!service || !service.name || typeof service.name !== 'string' || service.name.trim() === '') return null;

        // Find existing service with similar name (case-insensitive)
        let serviceDoc = await Service.findOne({
          name: { $regex: new RegExp('^' + escapeRegex(String(service.name).trim()) + '$', 'i') }
        });

        if (!serviceDoc) {
          // Map to valid category from enum or use 'other'
          const validCategory = mapToValidCategory(service.category);

          serviceDoc = await Service.create({
            name: service.name.trim(),
            category: validCategory,
            description: service.description || `Professional ${service.name.trim()} services`
          });
        }

        if (serviceDoc) {
          // Create provider service
          return ProviderService.create({
            providerId: provider._id,
            serviceId: serviceDoc._id,
            specialization: service.specialization,
            minPrice: service.minPrice || provider.startingPrice,
            maxPrice: service.maxPrice || (provider.startingPrice * 2),
            pricingType: service.pricingType || 'fixed',
            isAvailable: service.isAvailable !== false
          });
        }
        return null;
      });

      await Promise.all(servicePromises.filter(promise => promise !== null));
    }

    // Update schedule if provided
    if (schedule) {
      let providerSchedule = await ProviderSchedule.findOne({ providerId: provider._id });

      const defaultSchedule = {
        monday: { isAvailable: true, startTime: '09:00', endTime: '18:00' },
        tuesday: { isAvailable: true, startTime: '09:00', endTime: '18:00' },
        wednesday: { isAvailable: true, startTime: '09:00', endTime: '18:00' },
        thursday: { isAvailable: true, startTime: '09:00', endTime: '18:00' },
        friday: { isAvailable: true, startTime: '09:00', endTime: '18:00' },
        saturday: { isAvailable: false, startTime: '10:00', endTime: '16:00' },
        sunday: { isAvailable: false, startTime: '10:00', endTime: '14:00' }
      };

      if (!providerSchedule) {
        providerSchedule = new ProviderSchedule({
          providerId: provider._id,
          responseTime: schedule.responseTime || 'within-2-hours',
          serviceAreaRadius: schedule.serviceAreaRadius || 10,
          weeklySchedule: schedule.weeklySchedule || defaultSchedule,
          isAvailable: schedule.isAvailable !== false
        });
      } else {
        if (schedule.responseTime) providerSchedule.responseTime = schedule.responseTime;
        if (schedule.serviceAreaRadius) providerSchedule.serviceAreaRadius = schedule.serviceAreaRadius;
        if (schedule.weeklySchedule) providerSchedule.weeklySchedule = schedule.weeklySchedule;
        if (schedule.isAvailable !== undefined) providerSchedule.isAvailable = schedule.isAvailable;
        providerSchedule.updatedAt = new Date();
      }

      await providerSchedule.save();
    }

    // Get updated data
    const updatedProvider = await ServiceProvider.findOne({ userId: req.user.id });
    const updatedServices = await ProviderService.find({ providerId: provider._id })
      .populate('serviceId', 'name category');
    const updatedSchedule = await ProviderSchedule.findOne({ providerId: provider._id });

    res.json({
      success: true,
      message: provider.isNew ? 'Profile created successfully' : 'Profile updated successfully',
      data: {
        provider: withLatLng(updatedProvider),
        services: updatedServices,
        schedule: updatedSchedule
      }
    });

  } catch (error) {
    logger.error('Update provider profile error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to update provider profile',
    });
  }
};

// Helper function to map service name to valid category
function mapToValidCategory(category) {
  if (!category) return 'other';

  const categoryLower = category.toLowerCase().trim();
  const validCategories = [
    'plumbing', 'electrical', 'carpentry', 'cleaning',
    'painting', 'appliance-repair', 'moving', 'gardening',
    'pest-control', 'renovation', 'other'
  ];

  // Try to match based on keywords
  const categoryMapping = {
    'plumbing': ['plumber', 'pipe', 'leak', 'drain', 'water', 'toilet', 'bathroom'],
    'electrical': ['electric', 'wiring', 'light', 'socket', 'switch', 'power'],
    'carpentry': ['carpenter', 'wood', 'furniture', 'cabinet', 'door', 'window'],
    'cleaning': ['clean', 'maid', 'housekeeping', 'vacuum', 'dust'],
    'painting': ['paint', 'wall', 'color', 'brush'],
    'appliance-repair': ['appliance', 'fridge', 'washing', 'oven', 'microwave', 'ac', 'air conditioner'],
    'moving': ['move', 'pack', 'shift', 'transport'],
    'gardening': ['garden', 'lawn', 'plant', 'tree', 'landscape'],
    'pest-control': ['pest', 'insect', 'bug', 'rodent', 'termite'],
    'renovation': ['renovate', 'remodel', 'construction', 'build']
  };

  // Check if category is already valid
  if (validCategories.includes(categoryLower)) {
    return categoryLower;
  }

  // Try to match by keywords
  for (const [validCat, keywords] of Object.entries(categoryMapping)) {
    if (keywords.some(keyword => categoryLower.includes(keyword))) {
      return validCat;
    }
  }

  return 'other';
}

// Upload business images
const uploadBusinessImages = async (req, res) => {
  try {
    logger.debug('=== UPLOAD BUSINESS IMAGES ===');
    logger.debug('Files received:', req.files);

    const provider = await ServiceProvider.findOne({ userId: req.user.id });

    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found. Please create a profile first.'
      });
    }

    // Initialize businessImages array if it doesn't exist
    if (!provider.businessImages) {
      provider.businessImages = [];
    }

    // Process uploaded files from Cloudinary
    const uploadedImages = [];
    if (req.files && req.files.length > 0) {
      req.files.forEach(file => {
        // Cloudinary returns file in a different format
        uploadedImages.push({
          url: file.path, // Cloudinary URL
          filename: file.filename,
          originalName: file.originalname,
          publicId: file.filename, // Cloudinary public_id
          uploadedAt: new Date()
        });
      });

      // Add to existing images (max 10)
      provider.businessImages = [...provider.businessImages, ...uploadedImages].slice(0, 10);
      await provider.save();
    }

    res.json({
      success: true,
      message: 'Images uploaded successfully',
      data: {
        images: provider.businessImages
      }
    });

  } catch (error) {
    logger.error('Upload images error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to upload images',
    });
  }
};

// Delete business image
const deleteBusinessImage = async (req, res) => {
  try {
    const { imageIndex } = req.params;
    const provider = await ServiceProvider.findOne({ userId: req.user.id });

    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found'
      });
    }

    if (!provider.businessImages || !Array.isArray(provider.businessImages)) {
      return res.status(400).json({
        success: false,
        message: 'No images found'
      });
    }

    const index = parseInt(imageIndex);
    if (isNaN(index) || index < 0 || index >= provider.businessImages.length) {
      return res.status(400).json({
        success: false,
        message: 'Invalid image index'
      });
    }

    // Get the image to delete
    const imageToDelete = provider.businessImages[index];

    // Delete from Cloudinary if it has a publicId
    if (imageToDelete.publicId) {
      try {
        await cloudinary.uploader.destroy(imageToDelete.publicId);
        logger.debug('Deleted image from Cloudinary:', imageToDelete.publicId);
      } catch (cloudinaryError) {
        logger.error('Cloudinary delete error:', cloudinaryError);
        // Continue even if Cloudinary deletion fails
      }
    }

    // Remove image from array
    provider.businessImages.splice(index, 1);
    await provider.save();

    res.json({
      success: true,
      message: 'Image deleted successfully',
      data: {
        images: provider.businessImages
      }
    });

  } catch (error) {
    logger.error('Delete image error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to delete image'
    });
  }
};


// Update provider services only
const updateProviderServices = async (req, res) => {
  try {
    logger.debug('=== UPDATE PROVIDER SERVICES ===');
    logger.debug('User ID:', req.user.id);
    logger.debug('Service data:', req.body);

    const {
      categoryKey,
      subServiceKeys,
      customServiceName
    } = req.body;

    // Find provider
    let provider = await ServiceProvider.findOne({ userId: req.user.id });
    
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found'
      });
    }

    if (!categoryKey) {
      return res.status(400).json({
        success: false,
        message: 'Category selection is required'
      });
    }

    // Clear existing provider service
    await ProviderService.deleteOne({ providerId: provider._id });

    // Create new provider service
    const providerServiceData = {
      providerId: provider._id,
      categoryKey,
      subServiceKeys: subServiceKeys || [],
      customServiceName: categoryKey === 'other' ? customServiceName : null,
      minPrice: provider.startingPrice || 50,
      maxPrice: (provider.startingPrice || 50) * 2,
      pricingType: 'fixed',
      isAvailable: true,
      isApproved: categoryKey !== 'other' // Auto-approve non-other services
    };

    const newService = await ProviderService.create(providerServiceData);

    res.json({
      success: true,
      message: categoryKey === 'other' 
        ? 'Custom service saved successfully'
        : 'Services updated successfully',
      data: {
        service: newService
      }
    });

  } catch (error) {
    logger.error('Update provider services error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to update services',
    });
  }
};
const getNearbyProviders = async (req, res) => {
  try {
    logger.debug('=== GET NEARBY PROVIDERS ===');
    
    const { 
      latitude, 
      longitude, 
      radius = 10, // Default 10km radius
      service,
      minRating,
      maxPrice,
      page = 1,
      limit = 20
    } = req.query;

    if (!latitude || !longitude) {
      return res.status(400).json({
        success: false,
        message: 'Latitude and longitude are required'
      });
    }

    const userLat = parseFloat(latitude);
    const userLng = parseFloat(longitude);
    if (!Number.isFinite(userLat) || !Number.isFinite(userLng) || Math.abs(userLat) > 90 || Math.abs(userLng) > 180) {
      return res.status(400).json({ success: false, message: 'Invalid coordinates' });
    }
    const radiusKm = Math.min(Math.max(parseFloat(radius) || 10, 1), 100);
    const maxDistance = radiusKm * 1000; // meters

    // Base filter (the $geoNear stage supplies the geo constraint itself)
    const query = { isVerified: true };

    // Add service filter if provided
    if (service) {
      // This would require a more complex query with service joining
      // For now, we'll search in provider's services array
      query['languages'] = { $regex: escapeRegex(service), $options: 'i' };
    }

    // Add rating filter
    if (minRating) {
      query['rating.average'] = { $gte: parseFloat(minRating) };
    }

    // Add price filter
    if (maxPrice) {
      query.startingPrice = { $lte: parseFloat(maxPrice) };
    }

    const { page: pageNum, limit: limitNum, skip } = parsePagination({ page, limit }, { defaultLimit: 20, maxLimit: 50 });

    // Get nearby providers with distance calculation
    const providers = await ServiceProvider.aggregate([
      {
        $geoNear: {
          near: {
            type: 'Point',
            coordinates: [userLng, userLat]
          },
          distanceField: 'distance',
          maxDistance: maxDistance,
          spherical: true,
          query: query
        }
      },
      {
        $lookup: {
          from: 'providerservices',
          localField: '_id',
          foreignField: 'providerId',
          as: 'services'
        }
      },
      {
        $lookup: {
          from: 'providerschedules',
          localField: '_id',
          foreignField: 'providerId',
          as: 'schedule'
        }
      },
      { $unwind: { path: '$schedule', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          businessName: 1,
          description: 1,
          businessAddress: 1,
          experienceYears: 1,
          rating: 1,
          startingPrice: 1,
          emergencyCharge: 1,
          languages: 1,
          services: 1,
          businessImages: 1,
          isVerified: 1,
          distance: { $divide: ['$distance', 1000] }, // Convert to km
          latitude: { $arrayElemAt: ['$businessAddress.coordinates.coordinates', 1] },
          longitude: { $arrayElemAt: ['$businessAddress.coordinates.coordinates', 0] },
          schedule: 1
        }
      },
      { $skip: skip },
      { $limit: limitNum }
    ]);

    // Get total count ($near is not allowed in countDocuments, so use $geoWithin)
    const total = await ServiceProvider.countDocuments({
      ...query,
      'businessAddress.coordinates': {
        $geoWithin: { $centerSphere: [[userLng, userLat], maxDistance / 6378100] }
      }
    });

    res.json({
      success: true,
      data: providers,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    });

  } catch (error) {
    logger.error('Get nearby providers error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch nearby providers'
    });
  }
};

const Booking = require('../models/Booking');
const Review = require('../models/Review');

// Get provider dashboard stats
const getProviderDashboardStats = async (req, res) => {
  try {
    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    const providerId = provider._id;

    // Get current month and last month dates
    const now = new Date();
    const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);

    const [
      totalServices,
      activeBookings,
      lastMonthServices,
      currentMonthRevenue,
      lastMonthRevenue
    ] = await Promise.all([
      Booking.countDocuments({ providerId, status: 'completed' }),
      Booking.countDocuments({ providerId, status: { $in: ['pending', 'accepted', 'confirmed', 'in-progress'] } }),
      Booking.countDocuments({ providerId, status: 'completed', createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth } }),
      Booking.aggregate([
        { $match: { providerId, status: 'completed', createdAt: { $gte: startOfCurrentMonth } } },
        { $group: { _id: null, total: { $sum: '$totalPrice' } } }
      ]),
      Booking.aggregate([
        { $match: { providerId, status: 'completed', createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth } } },
        { $group: { _id: null, total: { $sum: '$totalPrice' } } }
      ])
    ]);

    const currRev = currentMonthRevenue[0]?.total || 0;
    const lastRev = lastMonthRevenue[0]?.total || 0;
    const revChange = lastRev === 0 ? 100 : ((currRev - lastRev) / lastRev) * 100;

    const servicesChange = lastMonthServices === 0 ? 100 : ((totalServices - lastMonthServices) / lastMonthServices) * 100;

    res.json({
      success: true,
      data: {
        totalServices: {
          value: totalServices,
          change: `${servicesChange >= 0 ? '+' : ''}${servicesChange.toFixed(1)}%`,
          trend: servicesChange >= 0 ? 'up' : 'down'
        },
        activeBookings: {
          value: activeBookings,
          change: '+0%', // Can be calculated vs last month if needed
          trend: 'up'
        },
        rating: {
          value: provider.rating?.average || 0,
          change: '+0.0', // Can be calculated vs last month if needed
          trend: 'up'
        },
        monthlyRevenue: {
          value: `₹${currRev}`,
          change: `${revChange >= 0 ? '+' : ''}${revChange.toFixed(1)}%`,
          trend: revChange >= 0 ? 'up' : 'down'
        }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

const getRecentServices = async (req, res) => {
  try {
    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    const bookings = await Booking.find({ providerId: provider._id })
      .populate('seekerId', 'name')
      .populate('serviceId', 'name')
      .sort({ createdAt: -1 })
      .limit(10);

    const formattedBookings = bookings.map(b => ({
      id: b._id,
      customer: b.seekerId?.name || 'Unknown Customer',
      service: b.serviceId?.name || 'General Service',
      date: new Date(b.bookingDate).toLocaleDateString(),
      time: b.bookingTime,
      status: b.status,
      amount: `₹${b.totalPrice}`
    }));

    res.json({
      success: true,
      data: formattedBookings
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

module.exports = {
  getProviderProfile,
  updateProviderProfile,
  updateProviderServices,
  uploadBusinessImages,
  deleteBusinessImage,
  getNearbyProviders,
  getProviderDashboardStats,
  getRecentServices
};