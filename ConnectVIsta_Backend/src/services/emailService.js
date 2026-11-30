const nodemailer = require('nodemailer');
const logger = require('../utils/logger');

let transporter = null;

/**
 * Provider order: Brevo HTTP API (BREVO_API_KEY; works on Render, which blocks outbound SMTP)
 * then plain SMTP (EMAIL_HOST/EMAIL_SERVICE; fine for local development).
 */
const brevoConfigured = () => Boolean(process.env.BREVO_API_KEY);
const smtpConfigured = () => Boolean((process.env.EMAIL_HOST || process.env.EMAIL_SERVICE) && process.env.EMAIL_USER && process.env.EMAIL_PASSWORD);
const isConfigured = () => brevoConfigured() || smtpConfigured();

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

const senderOf = () => ({
  name: process.env.EMAIL_FROM_NAME || 'ConnectVista',
  email: process.env.EMAIL_FROM || process.env.EMAIL_USER
});

const sendViaBrevo = async ({ to, toName, subject, html, text }) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: senderOf(),
        to: [{ email: to, ...(toName ? { name: toName } : {}) }],
        subject,
        htmlContent: html,
        textContent: text
      }),
      signal: ctrl.signal
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Brevo responded ${res.status}: ${body.slice(0, 300)}`);
    }
  } finally {
    clearTimeout(timer);
  }
};

/** Send one transactional email through whichever provider is configured. */
const sendEmail = async ({ to, toName, subject, html, text }) => {
  if (brevoConfigured()) return sendViaBrevo({ to, toName, subject, html, text });
  if (!smtpConfigured()) throw new Error('No email provider configured (set BREVO_API_KEY)');
  const s = senderOf();
  return getTransporter().sendMail({ from: `"${s.name}" <${s.email}>`, to, subject, text, html });
};

/**
 * Sends the password-reset email server-side so the reset token never has to travel
 * through (or be returned to) the browser.
 */
const sendPasswordResetEmail = async ({ to, name, token }) => {
  const link = `${frontendBaseUrl()}/reset-password/${token}`;
  await sendEmail({
    to,
    toName: name,
    subject: 'Reset your ConnectVista password',
    text: `Hi ${name || 'there'},

Use the link below to reset your password (valid for 1 hour):
${link}

If you did not request this you can ignore this email.`,
    html: `<p>Hi ${escapeHtml(name || 'there')},</p><p>Use the link below to reset your password (valid for 1 hour):</p><p><a href="${link}">Reset password</a></p><p>If you did not request this you can ignore this email.</p>`
  });
  logger.info('Password reset email sent');
};

module.exports = { isConfigured, sendEmail, sendPasswordResetEmail };
