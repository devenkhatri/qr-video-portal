'use client';

import { useEffect, useState } from 'react';
import { IconChevron } from './icons';
import NavGroups, { type NavProps } from './NavGroups';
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

interface SideBarProps extends NavProps {
  /** For screens with no top bar above the menu */
  fullHeight?: boolean;
}

/** Navigation on tablets and computers; phones use SideMenu. */
export default function SideBar({ fullHeight, ...nav }: SideBarProps) {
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
    <aside className={`${styles.side} ${fullHeight ? styles.full : ''} ${collapsed ? styles.collapsed : ''}`}>
      <button type="button" className={`${styles.item} ${styles.toggle}`} onClick={toggle} aria-label={label} aria-expanded={!collapsed} title={label}>
        <IconChevron size={18} className={collapsed ? undefined : styles.back} />
      </button>
      <nav aria-label="Admin sections">
        <NavGroups {...nav} classes={{ group: styles.group, heading: styles.heading, item: styles.item, active: styles.active }} iconSize={18} idPrefix="tab-btn-" tooltips={collapsed} />
      </nav>
    </aside>
  );
}
