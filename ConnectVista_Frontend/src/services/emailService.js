// Booking / status e-mails are sent by the backend. These stay as silent no-ops so existing callers keep working
// (they used to log the full booking payload, including personal data, to the browser console).

export const sendNewBookingEmail = () => Promise.resolve({ success: true });

export const sendBookingStatusUpdateEmail = () => Promise.resolve({ success: true });

export default { sendNewBookingEmail, sendBookingStatusUpdateEmail };
