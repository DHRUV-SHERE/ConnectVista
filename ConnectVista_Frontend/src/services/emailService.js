
// Password reset email is now sent by the backend (SMTP). Booking emails are server-side/disabled.

/**
 * Send New Booking Email to Provider
 * DISABLED: EmailJS Free Plan Limit (2 templates only)
 */
export const sendNewBookingEmail = (data) => {
  console.log('📧 EmailJS: New Booking email would be sent here (Disabled in Free Plan)', data);
  return Promise.resolve({ success: true, message: 'Email disabled in free plan' });
};

/**
 * Send Booking Status Update Email to Seeker
 * DISABLED: EmailJS Free Plan Limit (2 templates only)
 */
export const sendBookingStatusUpdateEmail = (data) => {
  console.log('📧 EmailJS: Status Update email would be sent here (Disabled in Free Plan)', data);
  return Promise.resolve({ success: true, message: 'Email disabled in free plan' });
};

export default {
  sendNewBookingEmail,
  sendBookingStatusUpdateEmail
};
