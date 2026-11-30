/**
 * Booking display helpers. Bookings reference a Service document by id, but most providers offer a
 * catalog service (a key in data/services.json) with no Service document, so the populated
 * `serviceId` is often null. We therefore denormalise the readable name onto the booking at creation
 * (serviceName / serviceCategory) and, for older bookings, derive it from the provider's service.
 */
const ProviderService = require('../models/ProviderService');
const { getCatalog } = require('./catalogService');

const titleCase = (v) => String(v || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** { name, category } for a ProviderService.mainService.name (catalog key or display name). */
const describeMainService = (mainName) => {
  if (!mainName) return null;
  const cat = (getCatalog().serviceCategories || []).find((c) => c.id === mainName || c.name === mainName);
  return cat ? { name: cat.name, category: cat.id } : { name: titleCase(mainName), category: String(mainName) };
};

/** Service info for a provider (their first listed service) or null. */
const serviceInfoForProvider = async (providerId) => {
  const ps = await ProviderService.findOne({ providerId }).select('mainService').lean();
  return describeMainService(ps && ps.mainService && ps.mainService.name);
};

/**
 * Makes sure every booking object (plain, already through withHistory) exposes
 * serviceId = { name, category, icon? } so UIs can always show which service was booked.
 * A populated Service document is left untouched. Never throws.
 */
const attachService = async (bookings) => {
  try {
    const list = (Array.isArray(bookings) ? bookings : [bookings]).filter(Boolean);
    const missing = list.filter((b) => !(b.serviceId && typeof b.serviceId === 'object' && b.serviceId.name));
    if (!missing.length) return bookings;

    const needLookup = [...new Set(missing.filter((b) => !b.serviceName).map((b) => String((b.providerId && b.providerId._id) || b.providerId)))];
    const byProvider = new Map();
    if (needLookup.length) {
      const rows = await ProviderService.find({ providerId: { $in: needLookup } }).select('providerId mainService').lean();
      rows.forEach((r) => byProvider.set(String(r.providerId), describeMainService(r.mainService && r.mainService.name)));
    }
    missing.forEach((b) => {
      const info = b.serviceName
        ? { name: b.serviceName, category: b.serviceCategory || '' }
        : byProvider.get(String((b.providerId && b.providerId._id) || b.providerId));
      if (info) b.serviceId = { name: info.name, category: info.category };
    });
  } catch (_) {
    /* display only */
  }
  return bookings;
};

module.exports = { describeMainService, serviceInfoForProvider, attachService };
