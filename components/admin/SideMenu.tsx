'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import type { AdminTab } from './AdminShell';
import { IconClose, IconExternal, IconLogout, IconMap, IconUsers, type IconChart } from './icons';
import styles from './SideMenu.module.css';

interface SideMenuProps {
  open: boolean;
  active: AdminTab;
  sections: { id: AdminTab; label: string; Icon: typeof IconChart }[];
  onSelect: (tab: AdminTab) => void;
  onClose: () => void;
  onLogout: () => void;
}

/** Phone navigation. A native modal dialog, which keeps focus inside and closes with Escape by itself. */
export default function SideMenu({ open, active, sections, onSelect, onClose, onLogout }: SideMenuProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // A wide screen hides this menu. Left open it would still block every click on the page.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 768px)');
    const close = () => { if (wide.matches) onClose(); };
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, [onClose]);

  const choose = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    // The dialog itself is only clicked on its backdrop: the panel covers the rest of it
    <dialog ref={ref} className={styles.menu} aria-label="Menu" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.panel}>
        <button type="button" className={`${styles.item} ${styles.close}`} onClick={onClose} aria-label="Close menu">
          <IconClose size={20} />
        </button>
        <nav aria-label="Admin sections">
          {sections.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`${styles.item} ${active === id ? styles.active : ''}`}
              aria-current={active === id ? 'page' : undefined}
              onClick={choose(() => onSelect(id))}
            >
              <Icon size={20} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className={styles.more}>
          <Link href="/camp" className={styles.item} onClick={onClose}><IconMap size={20} /><span>Camps</span></Link>
          <Link href="/camp/staff" className={styles.item} onClick={onClose}><IconUsers size={20} /><span>Staff</span></Link>
          <Link href="/" className={styles.item} target="_blank" rel="noreferrer" onClick={onClose}><IconExternal size={20} /><span>View the guidebook</span></Link>
          <button type="button" className={styles.item} onClick={choose(onLogout)}><IconLogout size={20} /><span>Sign out</span></button>
        </div>
      </div>
    </dialog>
  );
}
