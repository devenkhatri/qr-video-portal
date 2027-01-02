'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { IconClose, IconExternal, IconLogout } from './icons';
import NavGroups, { type NavProps } from './NavGroups';
import styles from './SideMenu.module.css';

interface SideMenuProps extends NavProps {
  open: boolean;
  onClose: () => void;
  /** With it, the admin's guidebook and sign-out entries are shown under the sections */
  onLogout?: () => void;
}

/** Phone navigation. A native modal dialog, which keeps focus inside and closes with Escape by itself. */
export default function SideMenu({ open, onClose, onLogout, onSelect, ...nav }: SideMenuProps) {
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
        <nav aria-label="Menu sections">
          <NavGroups
            {...nav}
            onSelect={onSelect && (tab => choose(() => onSelect(tab))())}
            onLeave={onClose}
            classes={{ group: styles.group, heading: styles.heading, item: styles.item, active: styles.active }}
            iconSize={20}
          />
        </nav>
        {onLogout && (
          <div className={styles.more}>
            <Link href="/" className={styles.item} target="_blank" rel="noreferrer" onClick={onClose}><IconExternal size={20} /><span>View the guidebook</span></Link>
            <button type="button" className={styles.item} onClick={choose(onLogout)}><IconLogout size={20} /><span>Sign out</span></button>
          </div>
        )}
      </div>
    </dialog>
  );
}
