const nodemailer = require('nodemailer');
const logger = require('../utils/logger');

let transporter = null;

const isConfigured = () => Boolean((process.env.EMAIL_HOST || process.env.EMAIL_SERVICE) && process.env.EMAIL_USER && process.env.EMAIL_PASSWORD);

const getTransporter = () => {
  if (transporter) return transporter;
  const base = process.env.EMAIL_SERVICE
    ? { service: process.env.EMAIL_SERVICE }
    : {
        host: process.env.EMAIL_HOST,
        port: parseInt(process.env.EMAIL_PORT, 10) || 587,
        secure: String(process.env.EMAIL_SECURE) === 'true'
      };
  transporter = nodemailer.createTransport({
    ...base,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASSWORD },
    connectionTimeout: 10000,
    socketTimeout: 15000
  });
  return transporter;
};

const escapeHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const frontendBaseUrl = () => (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/+$/, '');

/**
 * Sends the password-reset email server-side so the reset token never has to travel
 * through (or be returned to) the browser.
 */
const sendPasswordResetEmail = async ({ to, name, token }) => {
  const link = `${frontendBaseUrl()}/reset-password/${token}`;
  const from = `"${process.env.EMAIL_FROM_NAME || 'ConnectVista'}" <${process.env.EMAIL_FROM || process.env.EMAIL_USER}>`;
  await getTransporter().sendMail({
    from,
    to,
    subject: 'Reset your ConnectVista password',
    text: `Hi ${name || 'there'},\n\nUse the link below to reset your password (valid for 1 hour):\n${link}\n\nIf you did not request this you can ignore this email.`,
    html: `<p>Hi ${escapeHtml(name || 'there')},</p><p>Use the link below to reset your password (valid for 1 hour):</p><p><a href="${link}">Reset password</a></p><p>If you did not request this you can ignore this email.</p>`
  });
  logger.info('Password reset email sent');
};

module.exports = { isConfigured, sendPasswordResetEmail };
