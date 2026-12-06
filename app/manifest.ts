import type { MetadataRoute } from 'next';
import { SITE_NAME } from '@/lib/site';

// Makes the site installable ("Add to Home Screen") on Android/Chrome; iOS uses apple-icon.png.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    start_url: '/',
    display: 'standalone',
    background_color: '#0A0F1E',
    theme_color: '#0A0F1E',
    icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
  };
}
