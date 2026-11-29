const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { validate, schemas } = require('../middleware/validate');
const { publicFormLimiter } = require('../middleware/security');
const reports = require('../controllers/reportController');

router.post('/', auth(['seeker', 'provider']), publicFormLimiter, validate(schemas.createReport), reports.createReport);
router.get('/mine', auth(['seeker', 'provider']), reports.myReports);

module.exports = router;
