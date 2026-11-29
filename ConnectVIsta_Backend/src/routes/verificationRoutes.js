const express = require('express');
const router = express.Router();
const { uploadDocuments, getVerificationStatus, deleteDocument } = require('../controllers/verificationController');
const { uploadDocuments: uploadMiddleware } = require('../middleware/upload');
const auth = require('../middleware/auth');
const { validateParams } = require('../middleware/validate');

router.post('/upload', auth(['provider']), uploadMiddleware, uploadDocuments);
router.get('/status', auth(['provider']), getVerificationStatus);
router.delete('/document/:documentId', validateParams(['documentId']), auth(['provider']), deleteDocument);

module.exports = router;
