const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// Create storage engine for Multer
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'connectvista/verification',
    allowed_formats: ['jpg', 'jpeg', 'png', 'pdf', 'doc', 'docx'],
    resource_type: 'auto',
    transformation: [{ width: 1000, height: 1000, crop: 'limit' }]
  },
});

// Chat attachments: images (resized) and PDFs (stored as raw files so they download/open intact)
const chatStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: async (req, file) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    if (file.mimetype === 'application/pdf') {
      return { folder: 'connectvista/chat', resource_type: 'raw', public_id: `${id}.pdf` };
    }
    return {
      folder: 'connectvista/chat',
      resource_type: 'image',
      public_id: id,
      transformation: [{ width: 1600, height: 1600, crop: 'limit' }]
    };
  }
});

module.exports = {
  cloudinary,
  storage,
  chatStorage
};