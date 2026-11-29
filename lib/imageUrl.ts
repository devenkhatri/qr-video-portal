// Client-safe (no server imports) so the admin editor can preview images exactly as readers see them.

/**
 * Converts Google Drive share links to directly embeddable image URLs.
 * Other URLs are returned unchanged.
 */
export function normalizeImageUrl(url: string): string {
  const m =
    url.match(/drive\.google\.com\/file\/d\/([\w-]+)/) ||
    url.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]+)/);
  return m ? `https://lh3.googleusercontent.com/d/${m[1]}` : url;
}

const OPTIMIZABLE = /^https:\/\/(lh3\.googleusercontent\.com\/d\/|placehold\.co\/)/;

/**
 * Routes a Google Drive / placeholder image through the Next.js image optimizer (see next.config.mjs).
 * `width` must be one of Next's default sizes (640, 750, 828, 1080, 1200, 1920). Other URLs are returned unchanged.
 */
export function optimizedImageSrc(url: string, width: 828 | 1920): string {
  return OPTIMIZABLE.test(url) ? `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75` : url;
}
