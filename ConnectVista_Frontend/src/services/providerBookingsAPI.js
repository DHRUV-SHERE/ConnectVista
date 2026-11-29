import api from './api';

const clean = (obj) => Object.fromEntries(
  Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 'all')
);

/** Provider-side booking endpoints (filters, analytics, start, reschedule response). */
export const providerBookingsAPI = {
  /** GET /bookings/provider - { status, from, to, search, page, limit, dateField } */
  list: async (opts = {}) => (await api.get('/bookings/provider', { params: clean(opts) })).data,

  /** GET /bookings/provider/analytics - { from, to, granularity } */
  analytics: async (opts = {}) => (await api.get('/bookings/provider/analytics', { params: clean(opts) })).data,

  getById: async (id) => (await api.get(`/bookings/${id}`)).data,

  accept: async (id) => (await api.patch(`/bookings/${id}/accept`)).data,

  reject: async (id, reason = '') => (await api.patch(`/bookings/${id}/reject`, { reason })).data,

  /** accepted|confirmed -> in-progress */
  start: async (id) => (await api.patch(`/bookings/${id}/start`)).data,

  /** action: 'accept' | 'reject' */
  respondReschedule: async (id, action, note = '') =>
    (await api.patch(`/bookings/${id}/reschedule/respond`, { action, ...(note ? { note } : {}) })).data,
};

export const reviewsProviderAPI = {
  /** GET /reviews/mine - { rating, needsReply, sort, page, limit } */
  mine: async (opts = {}) => (await api.get('/reviews/mine', { params: clean(opts) })).data,
  reply: async (id, replyText) => (await api.patch(`/reviews/${id}/reply`, { replyText })).data,
};

export default providerBookingsAPI;
