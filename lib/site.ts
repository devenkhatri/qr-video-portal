/**
 * Single source for the product name shown in the header, page metadata, share text and docs.
 * Set NEXT_PUBLIC_SITE_NAME to rebrand (NEXT_PUBLIC_ so client components get it; rebuild to apply).
 */
export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || 'Onco Care';
/** Title used only in link previews (Open Graph / Twitter); the in-app name stays SITE_NAME. */
export const SHARE_TITLE = 'Oncocare - Self Help Education Portal for Cancer Care';
export const SITE_TAGLINE = 'Patient & caregiver guide';
export const SITE_DESCRIPTION =
  'A multilingual guide for patients, caregivers and health workers, with chapters, images and videos.';
/** Public address of the site, without a trailing slash, for absolute links in metadata and the sitemap. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')
).replace(/\/+$/, '');
