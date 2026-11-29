/**
 * Service catalog = static data/services.json + admin-managed Service documents.
 *
 * getCatalog() is synchronous (controllers already read the JSON synchronously): it returns the
 * last merged snapshot. refreshCatalog() rebuilds the snapshot from the database and is called on
 * boot (best effort) and after every admin catalog mutation, together with invalidateCatalogCache()
 * which also drops the cached HTTP responses of the public catalog routes.
 *
 * Merge rules:
 *  - an active Service whose `category` equals a JSON category id (or name) is appended to that category's subServices
 *  - an active Service with an unknown category creates a new category (id = slugified category)
 *  - inactive Services are hidden from the merged catalog
 */
const base = require('../../data/services.json');
const cache = require('../utils/cache');
const logger = require('../utils/logger');

let snapshot = base;

const slug = (v) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const titleCase = (v) =>
  String(v || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

const merge = (services) => {
  const categories = base.serviceCategories.map((c) => ({ ...c, subServices: [...c.subServices] }));
  const byKey = new Map();
  categories.forEach((c) => {
    byKey.set(c.id, c);
    byKey.set(slug(c.name), c);
  });

  services
    .filter((s) => s.isActive !== false)
    .forEach((s) => {
      const key = slug(s.category);
      let cat = byKey.get(key);
      if (!cat) {
        cat = { id: key, name: titleCase(s.category), description: '', icon: s.icon, subServices: [], custom: true };
        categories.push(cat);
        byKey.set(key, cat);
      }
      if (!cat.subServices.includes(s.name)) cat.subServices.push(s.name);
    });

  return { ...base, serviceCategories: categories };
};

const getCatalog = () => snapshot;

const invalidateCatalogCache = () => {
  // Public catalog / price-range responses are cached per URL by cacheResponse()
  cache.clear();
};

const refreshCatalog = async () => {
  try {
    const Service = require('../models/Service');
    const services = await Service.find({ isActive: true }).select('name category icon isActive').lean();
    snapshot = merge(services);
  } catch (err) {
    logger.warn('Catalog refresh failed, serving previous snapshot', { error: err.message });
  }
  invalidateCatalogCache();
  return snapshot;
};

module.exports = { getCatalog, refreshCatalog, invalidateCatalogCache, slug };
