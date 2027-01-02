'use client';

import { useEffect, useState } from 'react';
import type { AdminTab } from './AdminShell';
import { IconChevron } from './icons';
import NavGroups from './NavGroups';
import styles from './SideBar.module.css';

const KEY = 'adminMenuCollapsed';

/** The saved choice; with none, collapsed where the screen is too narrow for menu and page together. */
export function startsCollapsed(storage: () => Pick<Storage, 'getItem'>, narrow: boolean): boolean {
  try {
    const saved = storage().getItem(KEY);
    if (saved) return saved === 'yes';
  } catch {
    // storage is blocked
  }
  return narrow;
}

interface SideBarProps {
  active: AdminTab;
  onSelect: (tab: AdminTab) => void;
}

/** Section navigation on tablets and computers; phones use SideMenu. */
export default function SideBar({ active, onSelect }: SideBarProps) {
  const [collapsed, setCollapsed] = useState(false);

  // Only known in the browser
  useEffect(() => {
    setCollapsed(startsCollapsed(() => window.localStorage, window.matchMedia('(max-width: 1023px)').matches));
  }, []);

  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      window.localStorage.setItem(KEY, collapsed ? 'no' : 'yes');
    } catch {
      // the choice lasts for this visit
    }
  };

  const label = collapsed ? 'Expand menu' : 'Collapse menu';

  return (
    <aside className={`${styles.side} ${collapsed ? styles.collapsed : ''}`}>
      <button type="button" className={`${styles.item} ${styles.toggle}`} onClick={toggle} aria-label={label} aria-expanded={!collapsed} title={label}>
        <IconChevron size={18} className={collapsed ? undefined : styles.back} />
      </button>
      <nav aria-label="Admin sections">
        <NavGroups active={active} onSelect={onSelect} classes={{ group: styles.group, heading: styles.heading, item: styles.item, active: styles.active }} iconSize={18} idPrefix="tab-btn-" tooltips={collapsed} />
      </nav>
    </aside>
  );
}
