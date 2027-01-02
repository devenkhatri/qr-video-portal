'use client';

import { useCallback, useState, type ReactNode } from 'react';
import Link from 'next/link';
import ThemeSwitch from '@/components/ThemeSwitch';
import { useSiteName } from '@/components/SiteNameProvider';
import { IconActivity, IconChart, IconChat, IconEdit, IconExternal, IconHeart, IconKey, IconLogout, IconMap, IconMenu, IconQr, IconRefresh, IconSettings, IconUsers } from './icons';
import SideMenu from './SideMenu';
import styles from './AdminShell.module.css';

export type AdminTab = 'analytics' | 'users' | 'screening' | 'chapters' | 'content' | 'whatsapp' | 'partners' | 'api' | 'settings';

export const ADMIN_TABS: { id: AdminTab; label: string; Icon: typeof IconChart }[] = [
  { id: 'analytics', label: 'Analytics', Icon: IconChart },
  { id: 'users', label: 'Users', Icon: IconUsers },
  { id: 'screening', label: 'Screening', Icon: IconHeart },
  { id: 'chapters', label: 'Chapters', Icon: IconQr },
  { id: 'content', label: 'Content', Icon: IconEdit },
  { id: 'whatsapp', label: 'WhatsApp', Icon: IconChat },
  { id: 'partners', label: 'Partners', Icon: IconKey },
  { id: 'api', label: 'API usage', Icon: IconActivity },
  { id: 'settings', label: 'Settings', Icon: IconSettings },
];
const TABS = ADMIN_TABS;

interface AdminShellProps {
  active: AdminTab;
  onTabChange: (tab: AdminTab) => void;
  onRefresh: () => void;
  refreshing: boolean;
  onLogout: () => void;
  children: ReactNode;
}

export default function AdminShell({ active, onTabChange, onRefresh, refreshing, onLogout, children }: AdminShellProps) {
  const siteName = useSiteName();
  const [menuOpen, setMenuOpen] = useState(false);
  // Stable, so the menu's screen-width listener is added once
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  return (
    <div className={styles.shell} data-staff>
      <header className={styles.topbar}>
        <div className={styles.topInner}>
          <button
            type="button"
            id="admin-menu-btn"
            className={`${styles.action} ${styles.menuBtn}`}
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
          >
            <IconMenu size={22} />
          </button>
          <Link href="/admin" className={styles.brand} aria-label={`${siteName} admin`}>
            <span className={styles.mark} aria-hidden="true">
              <IconQr size={18} />
            </span>
            <span className={styles.brandText}>
              <span className={styles.brandName}>{siteName}</span>
              <span className={styles.brandRole}>Admin</span>
            </span>
          </Link>

          {/* Desktop section tabs */}
          <nav className={styles.tabs} aria-label="Admin sections">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                id={`tab-btn-${id}`}
                className={`${styles.tab} ${active === id ? styles.tabActive : ''}`}
                aria-current={active === id ? 'page' : undefined}
                onClick={() => onTabChange(id)}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className={styles.actions}>
            <ThemeSwitch />
            <button
              type="button"
              id="refresh-data-btn"
              className={styles.action}
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh data"
              title="Refresh data"
            >
              <IconRefresh size={18} className={refreshing ? styles.spin : undefined} />
            </button>
            <Link href="/camp" className={`${styles.action} ${styles.deskOnly}`} aria-label="Camps" title="Camps">
              <IconMap size={18} />
              <span className={styles.signOutText}>Camps</span>
            </Link>
            <Link href="/camp/staff" className={`${styles.action} ${styles.deskOnly}`} aria-label="Staff accounts" title="Staff accounts">
              <IconUsers size={18} />
              <span className={styles.signOutText}>Staff</span>
            </Link>
            <Link href="/" className={`${styles.action} ${styles.deskOnly}`} target="_blank" rel="noreferrer" aria-label="View the guidebook" title="View the guidebook">
              <IconExternal size={18} />
            </Link>
            <button type="button" className={`${styles.action} ${styles.deskOnly}`} onClick={onLogout} aria-label="Sign out" title="Sign out">
              <IconLogout size={18} />
              <span className={styles.signOutText}>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className={styles.content}>{children}</main>

      <SideMenu
        open={menuOpen}
        active={active}
        sections={TABS}
        onSelect={onTabChange}
        onClose={closeMenu}
        onLogout={onLogout}
      />
    </div>
  );
}
