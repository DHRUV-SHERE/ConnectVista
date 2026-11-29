const express = require('express');
const router = express.Router();
const { uploadDocuments, getVerificationStatus } = require('../controllers/verificationController');
const { uploadDocuments: uploadMiddleware } = require('../middleware/upload');
const auth = require('../middleware/auth');

router.post('/upload', auth(['provider']), uploadMiddleware, uploadDocuments);
router.get('/status', auth(['provider']), getVerificationStatus);

module.exports = router;
