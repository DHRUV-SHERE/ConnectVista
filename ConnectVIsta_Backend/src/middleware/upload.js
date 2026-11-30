const multer = require('multer');
const { storage } = require('../config/cloudinary');

const upload = multer({
  storage: storage,
  limits: {
    fileSize: (parseInt(process.env.MAX_UPLOAD_MB, 10) || 5) * 1024 * 1024, // MAX_UPLOAD_MB (default 5)
    files: 5 // Maximum 5 files
  },
  fileFilter: (req, file, cb) => {
    // Accept images and PDFs
    const allowedMimes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];
    
    const ext = (file.originalname.match(/\.([0-9a-z]+)$/i) || [])[1];
    const allowedExt = ['jpg', 'jpeg', 'png', 'pdf', 'doc', 'docx'];
    if (allowedMimes.includes(file.mimetype) && ext && allowedExt.includes(ext.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, PDF, DOC, and DOCX files are allowed.'), false);
    }
  }
});

// Middleware for multiple document uploads
const uploadDocuments = upload.fields([
  { name: 'businessRegistration', maxCount: 1 },
  { name: 'governmentId', maxCount: 1 },
  { name: 'addressProof', maxCount: 1 },
  { name: 'taxCertificate', maxCount: 1 },
  { name: 'insurance', maxCount: 1 }
]);

module.exports = {
  uploadDocuments
};