const express = require('express');
const router = express.Router();
const favouriteController = require('../controllers/favouriteController');
const auth = require('../middleware/auth');
const { validate, validateParams, schemas } = require('../middleware/validate');

// All routes require authentication and seeker role
router.use(auth(['seeker']));

// Get all favorite providers for logged-in seeker
router.get('/', favouriteController.getFavoriteProviders);

// Add a provider to favorites
router.post('/', validate(schemas.addFavorite), favouriteController.addFavoriteProvider);

// Remove a provider from favorites
router.delete('/:providerId', validateParams(['providerId']), favouriteController.removeFavoriteProvider);

// Check if a specific provider is favorited
router.get('/check/:providerId', validateParams(['providerId']), favouriteController.isFavorite);

// Bulk check favorite statuses for multiple providers
router.post('/check-bulk', validate(schemas.bulkFavorites), favouriteController.getFavoriteStatuses);

module.exports = router;
