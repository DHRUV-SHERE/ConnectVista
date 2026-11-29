const express = require('express');
const {
  getCategories,
  getSubServices,
  getProviderService,
  saveProviderService,
  deleteProviderService
} = require('../controllers/serviceController');
const auth = require('../middleware/auth');
const { cacheResponse } = require('../utils/cache');

const router = express.Router();

// Get all active categories (with optional provider counts)
// Static catalog: cache for 10 minutes
router.get('/categories', cacheResponse(10 * 60 * 1000), getCategories);

// Get sub-services by category
router.get('/categories/:categoryId/sub-services', cacheResponse(10 * 60 * 1000), getSubServices);

// Provider service management routes (protected)
router.get('/provider/service', auth(['provider']), getProviderService);
router.post('/provider/service', auth(['provider']), saveProviderService);
router.delete('/provider/service', auth(['provider']), deleteProviderService);

module.exports = router;
