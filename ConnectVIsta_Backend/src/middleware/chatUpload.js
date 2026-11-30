const multer = require('multer');
const { storage, chatStorage } = require('../config/cloudinary');

const MAX_CHAT_FILE_SIZE = 8 * 1024 * 1024; // 8MB
const ALLOWED = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'application/pdf': ['pdf']
};

const upload = multer({
  storage: chatStorage || storage,
  limits: { fileSize: MAX_CHAT_FILE_SIZE, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = ((file.originalname.match(/\.([0-9a-z]+)$/i) || [])[1] || '').toLowerCase();
    const okExt = ALLOWED[file.mimetype];
    if (okExt && okExt.includes(ext)) return cb(null, true);
    cb(new Error('Invalid file type. Only JPG, PNG, WebP images and PDF files can be sent in chat.'), false);
  }
}).single('file');

/** Runs multer and turns its errors into clean 400/413 JSON responses. */
const chatUpload = (req, res, next) => {
  upload(req, res, (err) => {
    if (!err) return next();
    if (err.name === 'MulterError') {
      const tooBig = err.code === 'LIMIT_FILE_SIZE';
      return res.status(tooBig ? 413 : 400).json({
        success: false,
        message: tooBig ? 'File is too large. The limit is 8 MB.' : 'Upload failed. Please attach a single file.'
      });
    }
    if (/Invalid file type/.test(err.message || '')) return res.status(400).json({ success: false, message: err.message });
    return next(err);
  });
};

module.exports = { chatUpload, MAX_CHAT_FILE_SIZE };
