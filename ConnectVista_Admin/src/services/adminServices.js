// Contact + support admin services. Shares the single axios instance in ./api.js
// (VITE_API_URL base, auth header, 401 handling).
import API from './api';

export const contactService = {
  getContacts: async (page = 1, limit = 10, filters = {}) => {
    const response = await API.get('/contact', { params: { page, limit, ...filters } });
    return response.data;
  },
  getContactById: async (id) => (await API.get(`/contact/${id}`)).data,
  updateContact: async (id, data) => (await API.patch(`/contact/${id}`, data)).data,
  deleteContact: async (id) => (await API.delete(`/contact/${id}`)).data,
  getContactStats: async () => (await API.get('/contact/stats')).data
};

export const supportService = {
  getSupportRequests: async (page = 1, limit = 10, filters = {}) => {
    const response = await API.get('/support', { params: { page, limit, ...filters } });
    return response.data;
  },
  getSupportRequestById: async (id) => (await API.get(`/support/${id}`)).data,
  updateSupportRequest: async (id, data) => (await API.patch(`/support/${id}`, data)).data,
  deleteSupportRequest: async (id) => (await API.delete(`/support/${id}`)).data,
  getSupportStats: async () => (await API.get('/support/stats')).data
};

export default { contactService, supportService };
