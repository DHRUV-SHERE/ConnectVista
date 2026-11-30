/**
 * Transactional e-mails (welcome, e-mail change verification, booking confirmed, invoice ready).
 * Everything here is fire-and-forget: it never throws and never blocks a request. A recipient who
 * switched off the e-mail channel (User.notificationPreferences.channels.email === false) only
 * receives security-critical mails (verification), never the informational ones.
 */
const User = require('../models/User');
const emailService = require('./emailService');
const logger = require('../utils/logger');

const escapeHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const frontendBaseUrl = () =>
  (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/+$/, '');

/** Minimal, client-safe HTML shell shared by every transactional mail. */
const layout = ({ heading, lines = [], cta }) => {
  const body = lines
    .map((l) => `<p style="margin:0 0 12px;color:#334155;font-size:15px;line-height:1.5">${escapeHtml(l)}</p>`)
    .join('');
  const button = cta
    ? `<p style="margin:20px 0"><a href="${escapeHtml(cta.url)}" style="background:#1b6fd0;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;display:inline-block">${escapeHtml(cta.label)}</a></p>`
    : '';
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:24px"><h2 style="margin:0 0 16px;color:#0f172a">${escapeHtml(heading)}</h2>${body}${button}<p style="margin:24px 0 0;color:#94a3b8;font-size:12px">ConnectVista - local services, on demand.</p></div>`;
  const text = [heading, '', ...lines, ...(cta ? ['', `${cta.label}: ${cta.url}`] : [])].join('\n');
  return { html, text };
};

/** Resolve the account e-mail and whether the user allows informational e-mail. */
const recipientOf = async (userId) => {
  const user = await User.findById(userId).select('email isActive notificationPreferences').lean();
  if (!user || user.isActive === false || !user.email || /@deleted\.invalid$/.test(user.email)) return null;
  const optedOut = user.notificationPreferences?.channels?.email === false;
  return { email: user.email, optedOut };
};

/**
 * sendToUser(userId, { subject, heading, lines, cta, critical })
 * Resolves to true when handed to the provider; false otherwise. Never rejects.
 */
const sendToUser = async (userId, { subject, heading, lines, cta, critical = false, name }) => {
  try {
    if (!emailService.isConfigured()) return false;
    const to = await recipientOf(userId);
    if (!to || (to.optedOut && !critical)) return false;
    const { html, text } = layout({ heading, lines, cta });
    await emailService.sendEmail({ to: to.email, toName: name, subject, html, text });
    return true;
  } catch (err) {
    logger.warn('Transactional email failed', { subject, error: err.message });
    return false;
  }
};

const welcome = ({ userId, name, role }) =>
  sendToUser(userId, {
    subject: 'Welcome to ConnectVista',
    heading: `Welcome, ${name || 'there'}!`,
    name,
    lines:
      role === 'provider'
        ? ['Your provider account is ready. Upload your verification documents so customers can start booking you.']
        : ['Your account is ready. Find trusted local professionals and book them in a few taps.'],
    cta: { label: 'Open ConnectVista', url: `${frontendBaseUrl()}/` }
  });

/** Verification link for a new e-mail address. Sent to the NEW address, so it bypasses the opt-out and the user lookup. */
const emailChangeVerification = async ({ to, name, token }) => {
  try {
    if (!emailService.isConfigured()) return false;
    const url = `${frontendBaseUrl()}/verify-email/${token}`;
    const { html, text } = layout({
      heading: 'Confirm your new e-mail address',
      lines: [
        `Hi ${name || 'there'}, confirm this address to finish changing your ConnectVista login e-mail. The link is valid for 24 hours.`,
        'If you did not request this you can ignore this e-mail; nothing will change.'
      ],
      cta: { label: 'Confirm e-mail', url }
    });
    await emailService.sendEmail({ to, toName: name, subject: 'Confirm your new ConnectVista e-mail', html, text });
    return true;
  } catch (err) {
    logger.warn('Email-change verification mail failed', { error: err.message });
    return false;
  }
};

const bookingConfirmed = ({ userId, providerName, date, time, bookingId }) =>
  sendToUser(userId, {
    subject: 'Your booking is confirmed',
    heading: 'Booking confirmed',
    lines: [
      `${providerName || 'Your service provider'} accepted your booking${date ? ` for ${date}` : ''}${time ? ` at ${time}` : ''}.`,
      bookingId ? `Reference: ${String(bookingId).slice(-8).toUpperCase()}` : ''
    ].filter(Boolean),
    cta: { label: 'View my bookings', url: `${frontendBaseUrl()}/user/bookings` }
  });

const invoiceReady = ({ userId, invoiceNumber, amount, paid }) =>
  sendToUser(userId, {
    subject: `Invoice ${invoiceNumber}`,
    heading: paid ? 'Payment recorded' : 'Your invoice is ready',
    lines: [
      paid
        ? `Invoice ${invoiceNumber} for Rs ${amount} was recorded as paid in cash. Thank you!`
        : `Invoice ${invoiceNumber} for Rs ${amount} is ready. You can pay it online from your invoices.`
    ],
    cta: { label: 'View invoices', url: `${frontendBaseUrl()}/user/invoices` }
  });

module.exports = { sendToUser, welcome, emailChangeVerification, bookingConfirmed, invoiceReady, layout };
