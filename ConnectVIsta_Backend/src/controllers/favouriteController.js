const logger = require('../utils/logger');
const FavoriteServiceProvider = require('../models/FavouriteServiceProvider');
const ServiceProvider = require('../models/ServiceProvider');
const ProviderService = require('../models/ProviderService');
const ServiceSeeker = require('../models/ServiceSeeker');

// Favourites are keyed by the ServiceSeeker id (the schema ref). Older rows were written with the User id:
// move them over the first time that seeker is seen by this process.
const migrated = new Set();
const resolveSeekerId = async (req) => {
  const seeker = await ServiceSeeker.findOne({ userId: req.user.id }).select('_id').lean();
  if (!seeker) return req.user.id;
  if (!migrated.has(req.user.id)) {
    migrated.add(req.user.id);
    try {
      await FavoriteServiceProvider.updateMany({ seekerId: req.user.id }, { $set: { seekerId: seeker._id } });
    } catch (err) {
      // a duplicate (same provider saved under both ids): keep the new row, drop the legacy one
      await FavoriteServiceProvider.deleteMany({ seekerId: req.user.id }).catch(() => {});
    }
  }
  return seeker._id;
};

// Get all favorite providers for a seeker
exports.getFavoriteProviders = async (req, res) => {
  try {
    const seekerId = await resolveSeekerId(req);

    const favorites = await FavoriteServiceProvider.find({ seekerId })
      .populate({
        path: 'providerId',
        select: 'businessName name businessAddress startingPrice rating isVerified verificationStatus userId',
        populate: {
          path: 'userId',
          select: 'name email phone'
        }
      })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    // Filter out any favorites where provider was deleted
    const validFavorites = favorites.filter(fav => fav.providerId);

    // One query for the categories of every favourite provider (no N+1)
    const services = await ProviderService.find({
      providerId: { $in: validFavorites.map(f => f.providerId._id) }
    }).select('providerId mainService.name minPrice').lean();
    const serviceByProvider = new Map(services.map(sv => [sv.providerId.toString(), sv]));

    const formattedFavorites = validFavorites.map(fav => ({
      favoriteId: fav._id,
      provider: {
        id: fav.providerId._id,
        businessName: fav.providerId.businessName,
        name: fav.providerId.name,
        businessAddress: fav.providerId.businessAddress,
        startingPrice: fav.providerId.startingPrice,
        category: serviceByProvider.get(fav.providerId._id.toString())?.mainService?.name || null,
        isVerified: !!fav.providerId.isVerified,
        latitude: fav.providerId.businessAddress?.coordinates?.coordinates?.[1] ?? null,
        longitude: fav.providerId.businessAddress?.coordinates?.coordinates?.[0] ?? null,
        rating: fav.providerId.rating?.average || 0,
        ratingCount: fav.providerId.rating?.count || 0,
        contact: {
          name: fav.providerId.userId?.name,
          email: fav.providerId.userId?.email,
          phone: fav.providerId.userId?.phone
        }
      },
      addedAt: fav.createdAt
    }));

    res.status(200).json({
      success: true,
      message: 'Favorite providers retrieved successfully',
      data: formattedFavorites,
      count: formattedFavorites.length
    });
  } catch (error) {
    logger.error('Error fetching favorite providers:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch favorite providers',
    });
  }
};

// Add a provider to favorites
exports.addFavoriteProvider = async (req, res) => {
  try {
    const seekerId = await resolveSeekerId(req);
    const { providerId } = req.body;

    if (!providerId) {
      return res.status(400).json({
        success: false,
        message: 'Provider ID is required'
      });
    }

    // Check if provider exists
    const provider = await ServiceProvider.findById(providerId);
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Service provider not found'
      });
    }

    // Check if already favorited
    const existingFavorite = await FavoriteServiceProvider.findOne({
      seekerId,
      providerId
    });

    if (existingFavorite) {
      return res.status(400).json({
        success: false,
        message: 'Provider is already in your favorites'
      });
    }

    // Create new favorite
    const favorite = new FavoriteServiceProvider({
      seekerId,
      providerId
    });

    await favorite.save();

    res.status(201).json({
      success: true,
      message: 'Provider added to favorites',
      data: {
        favoriteId: favorite._id,
        providerId: favorite.providerId,
        addedAt: favorite.createdAt
      }
    });
  } catch (error) {
    logger.error('Error adding favorite provider:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to add provider to favorites',
    });
  }
};

// Remove a provider from favorites
exports.removeFavoriteProvider = async (req, res) => {
  try {
    const seekerId = await resolveSeekerId(req);
    const { providerId } = req.params;

    if (!providerId) {
      return res.status(400).json({
        success: false,
        message: 'Provider ID is required'
      });
    }

    const favorite = await FavoriteServiceProvider.findOneAndDelete({
      seekerId,
      providerId
    });

    if (!favorite) {
      return res.status(404).json({
        success: false,
        message: 'Favorite not found'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Provider removed from favorites'
    });
  } catch (error) {
    logger.error('Error removing favorite provider:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to remove provider from favorites',
    });
  }
};

// Check if a provider is favorited
exports.isFavorite = async (req, res) => {
  try {
    const seekerId = await resolveSeekerId(req);
    const { providerId } = req.params;

    const favorite = await FavoriteServiceProvider.findOne({
      seekerId,
      providerId
    });

    res.status(200).json({
      success: true,
      isFavorite: !!favorite
    });
  } catch (error) {
    logger.error('Error checking favorite status:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to check favorite status',
    });
  }
};

// Get favorite status for multiple providers (bulk check)
exports.getFavoriteStatuses = async (req, res) => {
  try {
    const seekerId = await resolveSeekerId(req);
    const { providerIds } = req.body;

    if (!providerIds || !Array.isArray(providerIds)) {
      return res.status(400).json({
        success: false,
        message: 'Provider IDs array is required'
      });
    }

    const favorites = await FavoriteServiceProvider.find({
      seekerId,
      providerId: { $in: providerIds }
    }).select('providerId');

    const favoriteProviderIds = favorites.map(fav => fav.providerId.toString());

    const statuses = {};
    providerIds.forEach(id => {
      statuses[id] = favoriteProviderIds.includes(id);
    });

    res.status(200).json({
      success: true,
      data: statuses
    });
  } catch (error) {
    logger.error('Error checking favorite statuses:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to check favorite statuses',
    });
  }
};
