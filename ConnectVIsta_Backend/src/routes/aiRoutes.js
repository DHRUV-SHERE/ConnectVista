const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const auth = require('../middleware/auth');
const { optionalAuth } = require('../middleware/auth');
const { validate, Joi } = require('../middleware/validate');
const { schemas } = require('../middleware/validate');
const { aiLimiter, aiDailyLimiter } = require('../middleware/security');

const reviewSchema = Joi.object({
  rating: Joi.number().integer().min(1).max(5).required(),
  tags: Joi.array().items(Joi.string().trim().max(40)).max(10),
  serviceName: Joi.string().trim().max(100).allow('')
});

// Lets the UI hide AI features when no key is configured (no 503 noise in the browser console)
router.get('/status', (req, res) => res.json({ success: true, data: { available: !!process.env.GEMINI_API_KEY } }));

// Auth optional so the public landing page assistant works; always rate limited
// (optionalAuth runs before the daily cap so signed-in users get the larger allowance)
router.post('/chat', aiLimiter, optionalAuth, aiDailyLimiter, validate(schemas.aiChat), aiController.chat);
router.post('/review-suggestion', aiLimiter, auth(['seeker']), validate(reviewSchema), aiController.reviewSuggestion);

module.exports = router;
