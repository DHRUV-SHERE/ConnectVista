const swaggerJsdoc = require('swagger-jsdoc');

// Compact route table -> OpenAPI paths. [method, path, tag, summary, access]
const routes = [
  ['post', '/auth/signup', 'Auth', 'Register a seeker or provider', 'public'],
  ['post', '/auth/login', 'Auth', 'Login (rate limited)', 'public'],
  ['post', '/auth/refresh-token', 'Auth', 'Rotate refresh token (httpOnly cookie)', 'public'],
  ['post', '/auth/logout', 'Auth', 'Logout and revoke refresh token', 'public'],
  ['post', '/auth/forgot-password', 'Auth', 'Request password reset', 'public'],
  ['post', '/auth/reset-password', 'Auth', 'Reset password with token', 'public'],
  ['get', '/auth/profile', 'Auth', 'Current user + profile', 'any'],
  ['put', '/auth/profile', 'Auth', 'Update own profile (whitelisted fields)', 'any'],
  ['put', '/auth/change-password', 'Auth', 'Change password', 'any'],
  ['get', '/service-catalog/categories', 'Catalog', 'Service categories (cached)', 'public'],
  ['get', '/service-catalog/categories/{categoryId}/sub-services', 'Catalog', 'Sub-services of a category (cached)', 'public'],
  ['post', '/bookings', 'Bookings', 'Create booking', 'seeker'],
  ['get', '/bookings/seeker', 'Bookings', 'Seeker bookings (paginated)', 'seeker'],
  ['get', '/bookings/provider', 'Bookings', 'Provider bookings (paginated)', 'provider'],
  ['get', '/bookings/{id}', 'Bookings', 'Booking by id (participants only)', 'any'],
  ['patch', '/bookings/{id}/accept', 'Bookings', 'Accept booking', 'provider'],
  ['patch', '/bookings/{id}/reject', 'Bookings', 'Reject booking', 'provider'],
  ['patch', '/bookings/{id}/cancel', 'Bookings', 'Cancel booking', 'any'],
  ['patch', '/bookings/{id}/complete', 'Bookings', 'Complete booking', 'provider'],
  ['post', '/bookings/{id}/create-payment-order', 'Payments', 'Create Razorpay order for visiting charge', 'seeker'],
  ['post', '/bookings/{id}/verify-payment', 'Payments', 'Verify Razorpay payment (idempotent)', 'seeker'],
  ['post', '/payments/webhook', 'Payments', 'Razorpay webhook (HMAC signature on raw body)', 'public'],
  ['post', '/subscriptions/create-order', 'Subscriptions', 'Create subscription order', 'provider'],
  ['post', '/subscriptions/subscribe', 'Subscriptions', 'Verify payment and activate plan', 'provider'],
  ['get', '/subscriptions/my-subscription', 'Subscriptions', 'Current subscription', 'provider'],
  ['post', '/subscriptions/cancel', 'Subscriptions', 'Cancel subscription', 'provider'],
  ['get', '/wallet/details', 'Wallet', 'Wallet balance and transactions', 'provider'],
  ['post', '/wallet/create-topup-order', 'Wallet', 'Create top-up order', 'provider'],
  ['post', '/wallet/topup', 'Wallet', 'Verify top-up payment', 'provider'],
  ['patch', '/wallet/bank-details', 'Wallet', 'Update bank details', 'provider'],
  ['post', '/wallet/request-payout', 'Wallet', 'Request payout', 'provider'],
  ['post', '/invoices/generate', 'Invoices', 'Generate invoice for an own booking', 'provider'],
  ['post', '/invoices/complete-payment/{invoiceId}', 'Invoices', 'DISABLED (410): replaced by /invoices/{id}/pay/order + /pay/verify', 'provider'],
  ['get', '/invoices/provider', 'Invoices', 'Provider invoices (paginated)', 'provider'],
  ['get', '/invoices/seeker', 'Invoices', 'Seeker invoices (paginated)', 'seeker'],
  ['get', '/chat/conversations', 'Chat', 'Conversations', 'any'],
  ['get', '/chat/{bookingId}', 'Chat', 'Messages of a booking (participants only)', 'any'],
  ['post', '/chat/send', 'Chat', 'Send message', 'any'],
  ['get', '/notifications', 'Notifications', 'Own notifications (paginated)', 'any'],
  ['post', '/reviews', 'Reviews', 'Create review', 'seeker'],
  ['get', '/reviews/provider/{providerId}', 'Reviews', 'Provider reviews (paginated)', 'public'],
  ['post', '/ai/chat', 'AI', 'Gemini-backed assistant proxy (rate limited)', 'public'],
  ['post', '/ai/review-suggestion', 'AI', 'Generate review text', 'seeker'],
  ['post', '/auth/logout-all', 'Auth', 'Logout all devices (revokes refresh tokens, bumps tokenVersion)', 'any'],
  ['patch', '/bookings/{id}/start', 'Bookings', 'Start work (accepted -> in-progress)', 'provider'],
  ['patch', '/bookings/{id}/reschedule', 'Bookings', 'Propose a new date/time (pending: applied, accepted: needs provider response)', 'seeker'],
  ['patch', '/bookings/{id}/reschedule/respond', 'Bookings', 'Accept/reject a reschedule request', 'provider'],
  ['get', '/bookings/provider/analytics', 'Bookings', 'Provider analytics (earnings, funnel, top services, repeat rate, response time)', 'provider'],
  ['get', '/seeker/services/{categoryId}/providers', 'Seeker', 'Nearby providers with minRating/minPrice/maxPrice/available/sort filters', 'seeker'],
  ['get', '/reviews/mine', 'Reviews', 'Own reviews with rating/needsReply filters and summary', 'provider'],
  ['patch', '/reviews/{id}/reply', 'Reviews', 'Reply to a review', 'provider'],
  ['get', '/settings/notification-preferences', 'Settings', 'Own notification preferences', 'any'],
  ['put', '/settings/notification-preferences', 'Settings', 'Update own notification preferences', 'any'],
  ['post', '/chat/{bookingId}/read', 'Chat', 'Mark the other party messages as read', 'any'],
  ['post', '/invoices/{id}/pay/order', 'Invoices', 'Create Razorpay order for an online invoice (server-computed amount)', 'seeker'],
  ['post', '/invoices/{id}/pay/verify', 'Invoices', 'Verify Razorpay payment and settle invoice (idempotent)', 'seeker'],
  ['get', '/admin/stats/dashboard', 'Admin', 'Aggregated dashboard (cached 60s)', 'admin'],
  ['get', '/admin/users', 'Admin', 'Users (search, from, to, role, status, page, limit<=100)', 'admin'],
  ['get', '/admin/providers', 'Admin', 'Providers (search, from, to, status, page, limit<=100)', 'admin'],
  ['get', '/admin/seekers', 'Admin', 'Seekers (search, from, to, status, page, limit<=100)', 'admin'],
  ['get', '/admin/bookings', 'Admin', 'Bookings (search, from, to, status, paymentStatus)', 'admin'],
  ['get', '/admin/revenue', 'Admin', 'Revenue (period/from/to respected, chronological months)', 'admin'],
  ['get', '/admin/verifications', 'Admin', 'Verifications (search, from, to, status)', 'admin'],
  ['patch', '/admin/users/{id}/status', 'Admin', 'Activate/suspend a user (suspension revokes sessions)', 'admin'],
  ['post', '/admin/users/bulk-status', 'Admin', 'Bulk activate/suspend users', 'admin'],
  ['post', '/admin/verifications/bulk', 'Admin', 'Bulk approve/reject verifications', 'admin'],
  ['patch', '/admin/verifications/{id}', 'Admin', 'Overall verification decision', 'admin'],
  ['patch', '/admin/verifications/{id}/documents/{docId}', 'Admin', 'Approve/reject a single verification document', 'admin'],
  ['get', '/admin/reviews', 'Admin', 'Review moderation list', 'admin'],
  ['patch', '/admin/reviews/{id}/flag', 'Admin', 'Flag a review', 'admin'],
  ['patch', '/admin/reviews/{id}/unflag', 'Admin', 'Unflag a review', 'admin'],
  ['patch', '/admin/reviews/{id}/hide', 'Admin', 'Hide a review (recalculates provider rating)', 'admin'],
  ['patch', '/admin/reviews/{id}/unhide', 'Admin', 'Restore a hidden review', 'admin'],
  ['delete', '/admin/reviews/{id}', 'Admin', 'Soft-delete (hide) a review', 'admin'],
  ['get', '/admin/services', 'Admin', 'Catalog services list', 'admin'],
  ['post', '/admin/services', 'Admin', 'Create catalog service', 'admin'],
  ['put', '/admin/services/{id}', 'Admin', 'Update catalog service', 'admin'],
  ['delete', '/admin/services/{id}', 'Admin', 'Delete (soft when providers use it) catalog service', 'admin'],
  ['get', '/admin/notifications', 'Admin', 'Admin event notifications + pending queue counts', 'admin'],
  ['get', '/health', 'System', 'Health incl. DB state', 'public']
];

const paths = {};
for (const [method, path, tag, summary, access] of routes) {
  const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({
    name: m[1],
    in: 'path',
    required: true,
    schema: { type: 'string' }
  }));
  paths[path] = paths[path] || {};
  paths[path][method] = {
    tags: [tag],
    summary,
    description: `Access: ${access}`,
    parameters: params,
    security: access === 'public' ? [] : [{ bearerAuth: [] }],
    responses: { 200: { description: 'OK' }, 400: { description: 'Validation error' }, 401: { description: 'Unauthorized' }, 403: { description: 'Forbidden' } }
  };
}

const spec = swaggerJsdoc({
  definition: {
    openapi: '3.0.3',
    info: { title: 'ConnectVista API', version: '1.0.0', description: 'Service marketplace API (seekers, providers, admin).' },
    servers: [{ url: '/api' }],
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths
  },
  apis: []
});

module.exports = spec;
