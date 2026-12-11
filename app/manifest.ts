import type { MetadataRoute } from 'next';
import { getSettings } from '@/lib/settings';

// Makes the site installable ("Add to Home Screen") on Android/Chrome; iOS uses apple-icon.png.
export const revalidate = 60;

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { site_name: name } = await getSettings();
  return {
    name,
    short_name: name,
    start_url: '/',
    display: 'standalone',
    background_color: '#0A0F1E',
    theme_color: '#0A0F1E',
    icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
  };
}
