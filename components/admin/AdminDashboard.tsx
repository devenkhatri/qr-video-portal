'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import AdminShell, { ADMIN_TABS, type AdminTab } from './AdminShell';
import AnalyticsPanel from './AnalyticsPanel';
import ApiUsagePanel from './ApiUsagePanel';
import ChaptersPanel from './ChaptersPanel';
import ContentPanel from './ContentPanel';
import PartnersPanel from './PartnersPanel';
import ScreeningPanel from './ScreeningPanel';
import SessionWatch from './SessionWatch';
import { openDeviceStore } from '@/lib/campDevice';
import { fetchSend, signOut } from '@/lib/campSync';
import SettingsPanel from './SettingsPanel';
import UsersPanel from './UsersPanel';
import WhatsAppPanel from './WhatsAppPanel';

const TABS: AdminTab[] = ADMIN_TABS.map(t => t.id);

/**
 * Admin entry point. The active section lives in the URL (?tab=content), so a refresh or a shared
 * link lands on the same screen, and the browser back button behaves as people expect.
 */
export default function AdminDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const requested = params.get('tab');
  const active: AdminTab = TABS.includes(requested as AdminTab) ? (requested as AdminTab) : 'analytics';

  const [refreshKey, setRefreshKey] = useState(0);
  const [fetching, setFetching] = useState(false);
  const [baseUrl, setBaseUrl] = useState('');

  // Set by a panel holding a draft, so changing section can ask before it is lost
  const unsaved = useRef(false);
  const onUnsavedChange = useCallback((value: boolean) => {
    unsaved.current = value;
  }, []);

  // Needed for QR codes and links; only known in the browser
  useEffect(() => {
    setBaseUrl(window.location.origin);
  }, []);

  const onTabChange = useCallback(
    (tab: AdminTab) => {
      if (tab !== active && unsaved.current && !window.confirm('Discard your unsaved changes?')) return;
      router.replace(`${pathname}?tab=${tab}`, { scroll: false });
      window.scrollTo({ top: 0 });
    },
    [router, pathname, active]
  );

  const onLogout = useCallback(async () => {
    let done = false;
    try {
      // Also makes the camp screens on this device forget who was signed in
      done = await signOut(await openDeviceStore(), fetchSend, Date.now());
    } catch {
      done = await fetch('/api/admin/login', { method: 'DELETE' }).then(res => res.ok, () => false);
    }
    // Leaving the page would look like being signed out
    if (done) window.location.href = '/';
    else window.alert('Could not sign out. Check the connection and try again: you are still signed in.');
  }, []);

  return (
    <AdminShell
      active={active}
      onTabChange={onTabChange}
      onRefresh={() => setRefreshKey(k => k + 1)}
      refreshing={fetching}
      onLogout={onLogout}
    >
      <SessionWatch />
      {active === 'analytics' && <AnalyticsPanel refreshKey={refreshKey} onFetchingChange={setFetching} />}
      {active === 'users' && <UsersPanel refreshKey={refreshKey} onFetchingChange={setFetching} />}
      {active === 'screening' && <ScreeningPanel refreshKey={refreshKey} onFetchingChange={setFetching} onUnsavedChange={onUnsavedChange} />}
      {active === 'chapters' && baseUrl && (
        <ChaptersPanel baseUrl={baseUrl} refreshKey={refreshKey} onFetchingChange={setFetching} />
      )}
      {active === 'content' && <ContentPanel refreshKey={refreshKey} onFetchingChange={setFetching} />}
      {active === 'whatsapp' && <WhatsAppPanel refreshKey={refreshKey} onFetchingChange={setFetching} />}
      {active === 'partners' && <PartnersPanel refreshKey={refreshKey} onFetchingChange={setFetching} />}
      {active === 'api' && <ApiUsagePanel refreshKey={refreshKey} onFetchingChange={setFetching} />}
      {active === 'settings' && <SettingsPanel refreshKey={refreshKey} onFetchingChange={setFetching} />}
    </AdminShell>
  );
}
