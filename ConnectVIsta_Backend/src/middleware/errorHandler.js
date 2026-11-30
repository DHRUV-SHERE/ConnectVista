const logger = require('../utils/logger');

const notFound = (req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found', path: req.path, requestId: req.id });
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  let status = err.status || err.statusCode || 500;
  let message = 'Something went wrong';
  let fieldErrors;

  if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors || {}).map((e) => e.message).join(', ') || 'Validation failed';
    fieldErrors = Object.entries(err.errors || {}).map(([field, e]) => ({ field, message: e.message }));
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid ' + (err.path || 'value');
  } else if (err.code === 11000) {
    status = 409;
    message = 'Duplicate value: resource already exists';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body too large';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON body';
  } else if (err.name === 'MulterError') {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? `File too large (max ${(req.maxUploadMb || parseInt(process.env.MAX_UPLOAD_MB, 10) || 5)}MB)` : err.message;
  } else if (err.message && /Invalid file type|Only image files/.test(err.message)) {
    status = 400;
    message = err.message;
  } else if (status < 500 && err.expose !== false && err.message) {
    message = err.message;
  }

  if (status >= 500) {
    logger.error('Unhandled error', {
      requestId: req.id,
      method: req.method,
      url: req.originalUrl,
      error: err.message,
      stack: err.stack
    });
  } else {
    logger.warn('Request error', { requestId: req.id, method: req.method, url: req.originalUrl, status, error: err.message });
  }

  // Never expose stack traces or internal messages in responses
  res.status(status).json({ success: false, message, ...(fieldErrors && fieldErrors.length ? { errors: fieldErrors } : {}), requestId: req.id });
};

module.exports = { notFound, errorHandler };
