import API from './api';

export const invoiceAPI = {
  // Generate invoice and complete service
  generateInvoice: async (invoiceData) => {
    try {
      const response = await API.post('/invoices/generate', invoiceData);
      return response.data;
    } catch (error) {
      throw error.response?.data || { message: 'Failed to generate invoice' };
    }
  },

  // Get invoices for provider
  getProviderInvoices: async () => {
    try {
      const response = await API.get('/invoices/provider');
      return response.data;
    } catch (error) {
      throw error.response?.data || { message: 'Failed to fetch invoices' };
    }
  },

  // Get invoices for seeker
  getSeekerInvoices: async () => {
    try {
      const response = await API.get('/invoices/seeker');
      return response.data;
    } catch (error) {
      throw error.response?.data || { message: 'Failed to fetch invoices' };
    }
  },

  // Full detail of one invoice (charge breakdown, payments, timeline); seeker or provider owner only
  getInvoice: async (invoiceId) => {
    const response = await API.get(`/invoices/${invoiceId}`);
    return response.data;
  },

  // Seeker pays an online invoice: create a Razorpay order (or settle immediately when nothing is left to pay)
  createPaymentOrder: async (invoiceId) => {
    const response = await API.post(`/invoices/${invoiceId}/pay/order`);
    return response.data;
  },

  verifyPayment: async (invoiceId, { razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
    const response = await API.post(`/invoices/${invoiceId}/pay/verify`, { razorpayOrderId, razorpayPaymentId, razorpaySignature });
    return response.data;
  }
};
