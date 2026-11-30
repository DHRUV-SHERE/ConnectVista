// routes/seekerRoutes.js
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const seekerController = require('../controllers/seekerProfileController');
const account = require('../controllers/accountController');
const { validate, validateParams, schemas } = require('../middleware/validate');

// Get seeker profile
router.get('/profile', auth(['seeker']), seekerController.getSeekerProfile);

// Create or update seeker profile
router.put('/profile', auth(['seeker']), validate(schemas.seekerProfileUpdate, 'body', { stripUnknown: false }), seekerController.updateSeekerProfile);

// Update live location coordinates
router.post('/location', auth(['seeker']), validate(schemas.seekerLocation), seekerController.updateLocation);

// Clear location (optional)
router.delete('/location', auth(['seeker']), seekerController.clearLocation);

// Saved addresses
router.get('/addresses', auth(['seeker']), account.listAddresses);
router.post('/addresses', auth(['seeker']), validate(schemas.savedAddress), account.addAddress);
router.put('/addresses/:id', validateParams(['id']), auth(['seeker']), validate(schemas.savedAddressUpdate), account.updateAddress);
router.delete('/addresses/:id', validateParams(['id']), auth(['seeker']), account.deleteAddress);

module.exports = router;