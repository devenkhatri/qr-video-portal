import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/**
 * Served at /sitemap.xml. Only pages search engines may index belong here: the guide, screening and
 * start pages are marked noindex. The home page is Gujarati by default, with ?lang= for the others.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/?lang=hi', '/?lang=en', '/developers'].map(path => ({ url: `${SITE_URL}${path}` }));
}
