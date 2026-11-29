const express = require('express');
const router = express.Router();
const contactController = require('../controllers/contactController');
const auth = require('../middleware/auth');
const { validate, validateParams, schemas } = require('../middleware/validate');
const { publicFormLimiter } = require('../middleware/security');

// Public endpoint - submit contact form
router.post('/', publicFormLimiter, validate(schemas.contact), contactController.submitContact);

// Admin endpoints
router.get('/stats', auth(['admin']), contactController.getContactStats);
router.get('/', auth(['admin']), contactController.getAllContacts);
router.get('/:id', validateParams(['id']), auth(['admin']), contactController.getContactById);
router.patch('/:id', validateParams(['id']), auth(['admin']), validate(schemas.contactUpdate), contactController.updateContact);
router.delete('/:id', validateParams(['id']), auth(['admin']), contactController.deleteContact);

module.exports = router;
