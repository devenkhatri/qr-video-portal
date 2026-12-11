import { describe, expect, it, vi } from 'vitest';
import { generateMetadata } from '@/app/layout';

// next/font only works inside a Next.js build
vi.mock('next/font/google', () => {
  const font = () => ({ className: '', variable: '' });
  return { Inter: font, Noto_Sans_Gujarati: font, Noto_Sans_Devanagari: font };
});

describe('Google Search Console verification', () => {
  // Removing or changing this tag makes Search Console drop its verification of www.oncocare.co.in
  it('publishes the ownership token in the site-wide metadata', async () => {
    const metadata = await generateMetadata();
    expect(metadata.verification?.google).toBe('m91STssQuxqIaMlv4zWcqEk8IJxkQ275EnrcDHmNML4');
  });
});
