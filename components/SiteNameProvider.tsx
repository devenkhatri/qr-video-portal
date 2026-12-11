'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { SITE_NAME } from '@/lib/site';

// The name is a setting, read on the server by the root layout and handed to client components here
const SiteName = createContext(SITE_NAME);

export function SiteNameProvider({ name, children }: { name: string; children: ReactNode }) {
  return <SiteName.Provider value={name}>{children}</SiteName.Provider>;
}

export const useSiteName = () => useContext(SiteName);
