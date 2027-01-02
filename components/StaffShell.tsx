'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { IconMenu } from './admin/icons';
import type { NavProps } from './admin/NavGroups';
import SideBar from './admin/SideBar';
import SideMenu from './admin/SideMenu';
import styles from './StaffShell.module.css';

const OpenMenu = createContext<(() => void) | null>(null);

/** For a screen's header: opens the side menu on phones. */
export function MenuButton() {
  const open = useContext(OpenMenu);
  if (!open) return null;
  return (
    <button type="button" className={styles.menuBtn} onClick={open} aria-label="Open menu">
      <IconMenu size={22} />
    </button>
  );
}

/** The side menu for the camp, reports and staff screens, which sit outside the admin. */
export default function StaffShell({ children, ...nav }: Omit<NavProps, 'onSelect'> & { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Stable, so the menu's screen-width listener is added once
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const openMenu = useCallback(() => setMenuOpen(true), []);

  return (
    <OpenMenu.Provider value={openMenu}>
      <div className={styles.shell}>
        <SideBar {...nav} fullHeight />
        {children}
        <SideMenu {...nav} open={menuOpen} onClose={closeMenu} />
      </div>
    </OpenMenu.Provider>
  );
}
