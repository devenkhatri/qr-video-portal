'use client';

import { IconMoon, IconSun } from '@/components/admin/icons';
import { useTheme } from './useTheme';
import styles from './ThemeSwitch.module.css';

export default function ThemeSwitch() {
  const { theme, toggle } = useTheme();
  const label = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
  return (
    <button type="button" className={styles.switch} onClick={toggle} aria-label={label} title={label}>
      {theme === 'light' ? <IconMoon size={18} /> : <IconSun size={18} />}
    </button>
  );
}
