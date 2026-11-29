const express = require('express');
const router = express.Router();
const supportController = require('../controllers/supportController');
const auth = require('../middleware/auth');
const { validate, validateParams, schemas } = require('../middleware/validate');

// Provider routes
router.post('/', auth(['provider', 'seeker']), validate(schemas.supportCreate), supportController.createSupportRequest);
router.get('/my-requests', auth(['provider', 'seeker']), supportController.getProviderSupportRequests);
router.delete('/my-requests/:id', validateParams(['id']), auth(['provider', 'seeker']), supportController.deleteMyRequest);
router.get('/my-requests/:id', validateParams(['id']), auth(['provider', 'seeker']), supportController.getSupportRequestById);

// Admin routes
router.get('/stats', auth(['admin']), supportController.getSupportStats);
router.get('/', auth(['admin']), supportController.getAllSupportRequests);
router.get('/:id', validateParams(['id']), auth(['admin']), supportController.getSupportRequestById);
router.patch('/:id', validateParams(['id']), auth(['admin']), validate(schemas.supportUpdate), supportController.updateSupportRequest);
router.delete('/:id', validateParams(['id']), auth(['admin']), supportController.deleteSupportRequest);

module.exports = router;
