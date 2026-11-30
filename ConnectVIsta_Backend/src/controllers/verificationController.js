const logger = require('../utils/logger');
const ProviderVerification = require('../models/ProviderVerification');
const ServiceProvider = require('../models/ServiceProvider');
const User = require('../models/User');
const Notification = require('../models/Notification');
const socketManager = require('../utils/socketManager');
const { cloudinary } = require('../config/cloudinary');

// 🔁 Map frontend field names → DB enum values
const mapDocumentType = (type) => {
  const map = {
    businessRegistration: 'business-registration',
    governmentId: 'government-id',
    addressProof: 'address-proof',
    taxCertificate: 'tax-certificate',
    insurance: 'insurance'
  };
  return map[type] || type;
};

const uploadDocuments = async (req, res) => {
  try {
    logger.debug("==== UPLOAD START ====");
    logger.debug("User:", req.user);
    logger.debug("Files:", req.files);

    if (!req.files || Object.keys(req.files).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No files received. Please upload at least one document.'
      });
    }

    const providerId = req.user.id;

    const provider = await ServiceProvider.findOne({ userId: providerId });
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Service provider not found'
      });
    }

    const documents = [];

    for (const [fieldName, fileArray] of Object.entries(req.files)) {
      if (!fileArray || !fileArray.length) continue;

      const file = fileArray[0];

      documents.push({
        documentType: mapDocumentType(fieldName), // ✅ FIXED
        documentUrl: file.path,
        status: 'pending',
        uploadedAt: new Date()
      });
    }

    let verification = await ProviderVerification.findOne({
      providerId: provider._id
    });

    // Did this upload resubmit something that was rejected (or follow an overall rejection)?
    let resubmission = false;

    if (!verification) {
      verification = await ProviderVerification.create({
        providerId: provider._id,
        documents,
        overallStatus: 'pending'
      });
    } else {
      const incomingTypes = new Set(documents.map((d) => d.documentType));
      const replaced = verification.documents.filter((d) => incomingTypes.has(d.documentType));
      resubmission =
        verification.overallStatus === 'rejected' || replaced.some((d) => d.status === 'rejected');

      // Re-upload REPLACES the document of the same type, so only the latest upload per type exists
      // (and stale approved/rejected copies can never decide the overall status).
      if (replaced.length) verification.documents.pull(...replaced.map((d) => d._id));
      verification.documents.push(...documents);
      // The new documents are pending, so the verification needs an admin decision again
      verification.overallStatus = 'pending';
      await verification.save();
    }

    // An already-verified provider adding/refreshing documents keeps working while admins review;
    // they only lose verified status when they were not verified yet or are resubmitting a rejection.
    if (!provider.isVerified || resubmission) {
      provider.verificationStatus = 'pending';
      provider.isVerified = false;
      await provider.save();
    }

    // Notify Admins
    try {
      const admins = await User.find({ role: 'admin' });
      const notificationPromises = admins.map(admin => {
        const notification = new Notification({
          userId: admin._id,
          title: 'New Verification Request',
          message: `Provider "${provider.businessName || req.user.name}" has uploaded new documents for verification.`,
          category: 'admin',
          type: 'info',
          actionUrl: `/admin/verification`
        });
        return notification.save().then(notif => {
          socketManager.emitToUser(admin._id.toString(), 'notification:new', notif);
        });
      });
      await Promise.all(notificationPromises);
    } catch (notifError) {
      logger.error('Failed to notify admins of verification upload:', notifError);
    }

    return res.status(200).json({
      success: true,
      message: 'Documents uploaded successfully',
      data: verification
    });

  } catch (error) {
    logger.error('🔥 UPLOAD ERROR:', { error: error.message });
    return res.status(500).json({
      success: false,
      message: 'Server error' || 'Internal Server Error'
    });
  }
};

// Get verification status
const getVerificationStatus = async (req, res) => {
  try {
    logger.debug("=== GET VERIFICATION STATUS ===");
    logger.debug("User ID from token:", req.user?.id);
    
    const providerId = req.user.id;
    
    // Find the service provider
    const provider = await ServiceProvider.findOne({ userId: providerId });
    logger.debug("Found provider:", provider ? `Yes (${provider.businessName})` : 'No');
    
    if (!provider) {
      // If no provider record exists, create a basic one
      logger.debug("Creating provider record...");
      const newProvider = await ServiceProvider.create({
        userId: providerId,
        businessName: "My Business",
        verificationStatus: "not-submitted",
        isVerified: false
      });
      
      return res.json({
        success: true,
        data: {
          provider: {
            isVerified: false,
            verificationStatus: "not-submitted"
          },
          verification: null
        }
      });
    }

    const verification = await ProviderVerification.findOne({ 
      providerId: provider._id 
    }).populate('reviewedBy', 'email name');

    logger.debug("Verification data:", verification ? "Found" : "Not found");

    // Extra, additive fields: submittedAt / reviewedAt / rejectionReason (overall and per document)
    let verificationOut = null;
    if (verification) {
      verificationOut = verification.toObject();
      verificationOut.submittedAt = verification.createdAt;
      verificationOut.reviewedAt = verification.reviewedAt || null;
      verificationOut.rejectionReason = verification.rejectionReason || null;
      verificationOut.documents = (verificationOut.documents || []).map(d => ({
        ...d,
        submittedAt: d.uploadedAt || verification.createdAt,
        reviewedAt: d.reviewedAt || null,
        rejectionReason: d.rejectionReason || null
      }));
    }

    res.json({
      success: true,
      data: {
        provider: {
          isVerified: provider.isVerified,
          verificationStatus: provider.verificationStatus || "not-submitted",
          rejectionReason: verification?.rejectionReason || null,
          reviewedAt: verification?.reviewedAt || null,
          submittedAt: verification?.createdAt || null
        },
        verification: verificationOut
      }
    });

  } catch (error) {
    logger.error('❌ Get verification error:', { error: error.message });
    logger.error('Error stack:', error.stack);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch verification status',
    });
  }
};

// Get all pending verifications (Admin only)
const getPendingVerifications = async (req, res) => {
  try {
    const pendingVerifications = await ProviderVerification.find({ 
      overallStatus: 'pending' 
    })
    .populate({
      path: 'providerId',
      populate: {
        path: 'userId',
        select: 'email phone'
      }
    })
    .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: pendingVerifications.length,
      data: pendingVerifications
    });

  } catch (error) {
    logger.error('Get pending verifications error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch pending verifications'
    });
  }
};

// Update verification status (Admin only)
const updateVerificationStatus = async (req, res) => {
  try {
    const { verificationId } = req.params;
    const { status, rejectionReason, documentUpdates } = req.body;
    const adminId = req.user.id;

    const verification = await ProviderVerification.findById(verificationId);
    if (!verification) {
      return res.status(404).json({
        success: false,
        message: 'Verification not found'
      });
    }

    // Update individual document statuses if provided
    if (documentUpdates && Array.isArray(documentUpdates)) {
      documentUpdates.forEach(update => {
        const doc = verification.documents.id(update.documentId);
        if (doc) {
          doc.status = update.status || doc.status;
          doc.rejectionReason = update.rejectionReason;
          doc.reviewedAt = new Date();
        }
      });
    }

    // Update overall status
    verification.overallStatus = status;
    verification.reviewedBy = adminId;
    verification.reviewedAt = new Date();
    
    if (status === 'rejected' && rejectionReason) {
      verification.rejectionReason = rejectionReason;
    }

    await verification.save();

    // Update provider's verification status
    const provider = await ServiceProvider.findById(verification.providerId);
    if (provider) {
      provider.verificationStatus = status;
      provider.isVerified = status === 'approved';
      provider.updatedAt = new Date();
      await provider.save();
    }

    res.json({
      success: true,
      message: `Verification ${status}`,
      data: verification
    });

  } catch (error) {
    logger.error('Update verification error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to update verification status'
    });
  }
};

// Delete document (Provider can delete their own pending documents)
const deleteDocument = async (req, res) => {
  try {
    const providerId = req.user.id;
    const { documentId } = req.params;

    const provider = await ServiceProvider.findOne({ userId: providerId });
    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Service provider not found'
      });
    }

    const verification = await ProviderVerification.findOne({ 
      providerId: provider._id 
    });

    if (!verification) {
      return res.status(404).json({
        success: false,
        message: 'Verification not found'
      });
    }

    // Find the document
    const document = verification.documents.id(documentId);
    if (!document) {
      return res.status(404).json({
        success: false,
        message: 'Document not found'
      });
    }

    // Only allow deletion of pending documents
    if (document.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Only pending documents can be deleted'
      });
    }

    // Delete from Cloudinary
    const publicId = document.documentUrl.split('/').pop().split('.')[0];
    try {
      await cloudinary.uploader.destroy(`connectvista/verification/${publicId}`);
    } catch (e) {
      logger.warn('Cloudinary delete failed (document removed anyway)', { error: e.message });
    }

    // Remove document from array
    verification.documents.pull(documentId);
    await verification.save();

    res.json({
      success: true,
      message: 'Document deleted successfully'
    });

  } catch (error) {
    logger.error('Delete document error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to delete document'
    });
  }
};

module.exports = {
  uploadDocuments,
  getVerificationStatus,
  getPendingVerifications,
  updateVerificationStatus,
  deleteDocument
};