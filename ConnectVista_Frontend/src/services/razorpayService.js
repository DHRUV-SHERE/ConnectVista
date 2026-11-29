const RAZORPAY_KEY_ID = import.meta.env.VITE_RAZORPAY_KEY_ID;

// Load Razorpay checkout script once
function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Open Razorpay checkout
 * @param {object} options
 * @param {string} options.orderId  - Razorpay order ID from backend
 * @param {number} options.amount   - Amount in INR (display only)
 * @param {string} options.name     - Company/product name shown in modal
 * @param {string} options.description - Payment description
 * @param {string} options.prefillName
 * @param {string} options.prefillEmail
 * @param {string} options.prefillContact
 * @returns {Promise<{razorpay_payment_id, razorpay_order_id, razorpay_signature}>}
 */
export async function openRazorpayCheckout({ orderId, amount, name, description, prefillName, prefillEmail, prefillContact }) {
  const loaded = await loadRazorpayScript();
  if (!loaded) {
    throw new Error('Failed to load Razorpay checkout. Check your internet connection.');
  }

  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: RAZORPAY_KEY_ID,
      order_id: orderId,
      amount: amount * 100, // paise
      currency: 'INR',
      name: name || 'ConnectVista',
      description: description || 'Payment',
      image: '/ConnectVistaLogo.png',
      prefill: {
        name: prefillName || '',
        email: prefillEmail || '',
        contact: prefillContact || ''
      },
      theme: { color: '#1b6fd0' },
      modal: {
        ondismiss: () => reject(new Error('Payment cancelled by user'))
      },
      handler: (response) => {
        resolve({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature
        });
      }
    });
    rzp.open();
  });
}
