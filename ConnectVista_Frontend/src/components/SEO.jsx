import { useEffect } from 'react';
import logo from '../assets/ConnectVistaLogo.png';

/**
 * SEO - sets document head tags without extra dependencies.
 * Renders nothing. Safe to place anywhere in a page component.
 *
 * Props: title, description, keywords, image, url (canonical; defaults to the
 * current origin + path), type ('website' | 'article'), noindex (bool),
 * jsonLd (object | object[]) - structured data, injected as ld+json.
 */
const SITE = 'ConnectVista';
const DEFAULT_DESC =
  'Find and book verified local service providers near you. From home repairs to beauty and wellness, ConnectVista makes booking trusted professionals simple.';

const origin = () => (typeof window !== 'undefined' ? window.location.origin : '');
const abs = (p) => (!p ? '' : /^https?:/i.test(p) ? p : origin() + (p.startsWith('/') ? p : '/' + p));

function upsertMeta(attr, key, content) {
  if (content == null || content === '') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

/* ---------- JSON-LD builders ---------- */
export const organizationLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE,
  url: origin(),
  logo: abs(logo),
  email: 'info.hexcodebreaker@gmail.com',
  telephone: '+91 93168 46548',
  address: {
    '@type': 'PostalAddress',
    addressLocality: 'Ahmedabad',
    addressRegion: 'Gujarat',
    postalCode: '382330',
    addressCountry: 'IN',
  },
});

export const websiteLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE,
  url: origin(),
});

export const faqLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map((i) => ({
    '@type': 'Question',
    name: i.q,
    acceptedAnswer: { '@type': 'Answer', text: i.a },
  })),
});

export default function SEO({
  title = `${SITE} - Book trusted local service providers`,
  description = DEFAULT_DESC,
  keywords = 'local services, service marketplace, book service provider, home services, verified professionals, ConnectVista',
  image,
  url,
  type = 'website',
  noindex = false,
  jsonLd,
}) {
  const ld = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    const fullTitle = title.includes(SITE) ? title : `${title} | ${SITE}`;
    const canonical = url || origin() + window.location.pathname;
    const img = abs(image || '/og-image.png');

    document.title = fullTitle;
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'keywords', keywords);
    upsertMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
    upsertLink('canonical', canonical);

    upsertMeta('property', 'og:type', type);
    upsertMeta('property', 'og:site_name', SITE);
    upsertMeta('property', 'og:title', fullTitle);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonical);
    upsertMeta('property', 'og:image', img);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', fullTitle);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', img);
  }, [title, description, keywords, image, url, type, noindex]);

  useEffect(() => {
    if (!ld) return undefined;
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.dataset.cvSeo = 'true';
    el.text = ld;
    document.head.appendChild(el);
    return () => el.remove();
  }, [ld]);

  return null;
}
