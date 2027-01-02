'use client';

import { useEffect, useState } from 'react';
import type { AdminTab } from './AdminShell';
import { IconChevron, type IconChart } from './icons';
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
  sections: { id: AdminTab; label: string; Icon: typeof IconChart }[];
  onSelect: (tab: AdminTab) => void;
}

/** Section navigation on tablets and computers; phones use SideMenu. */
export default function SideBar({ active, sections, onSelect }: SideBarProps) {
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
        {sections.map(({ id, label: name, Icon }) => (
          <button
            key={id}
            type="button"
            id={`tab-btn-${id}`}
            className={`${styles.item} ${active === id ? styles.active : ''}`}
            aria-current={active === id ? 'page' : undefined}
            title={collapsed ? name : undefined}
            onClick={() => onSelect(id)}
          >
            <Icon size={18} />
            <span>{name}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}
