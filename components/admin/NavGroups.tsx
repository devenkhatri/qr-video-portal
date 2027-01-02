'use client';

import Link from 'next/link';
import type { Role } from '@/lib/staffAuth';
import type { AdminTab } from './AdminShell';
import { IconActivity, IconBadge, IconBook, IconChart, IconChat, IconEdit, IconHeart, IconKey, IconMap, IconQr, IconSettings, IconUsers } from './icons';

/** The staff screens that are pages of their own, outside the admin tabs */
export type StaffPage = 'camps' | 'reports' | 'staff';

/** A section of the admin, or a staff page. Without \`roles\`, only a super admin sees it. */
type Item = { label: string; Icon: typeof IconChart; roles?: Role[] } & ({ id: AdminTab } | { id: StaffPage; href: string });

const EVERYONE: Role[] = ['super_admin', 'manager', 'camp_creator'];

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Overview',
    items: [
      { id: 'analytics', label: 'Analytics', Icon: IconChart },
      { id: 'users', label: 'Users', Icon: IconUsers },
    ],
  },
  {
    title: 'Guidebook',
    items: [
      { id: 'chapters', label: 'Chapters', Icon: IconQr },
      { id: 'content', label: 'Content', Icon: IconEdit },
      { id: 'screening', label: 'Screening', Icon: IconHeart },
    ],
  },
  {
    title: 'Outreach',
    items: [
      { id: 'camps', href: '/camp', label: 'Camps', Icon: IconMap, roles: EVERYONE },
      { id: 'reports', href: '/camp/reports', label: 'Reports', Icon: IconBook, roles: EVERYONE },
      { id: 'whatsapp', label: 'WhatsApp', Icon: IconChat },
    ],
  },
  {
    title: 'Partner API',
    items: [
      { id: 'partners', label: 'Partners', Icon: IconKey },
      { id: 'api', label: 'API usage', Icon: IconActivity },
    ],
  },
  {
    title: 'Admin',
    items: [
      { id: 'staff', href: '/camp/staff', label: 'Staff', Icon: IconBadge, roles: ['super_admin', 'manager'] },
      { id: 'settings', label: 'Settings', Icon: IconSettings },
    ],
  },
];

export interface NavProps {
  /** The admin tab or staff page being looked at */
  current: AdminTab | StaffPage;
  role: Role;
  /** Without internet only the camp screen opens, from the copy on the device */
  online?: boolean;
  /** Switches admin tabs in place. Without it the tabs are links to the admin. */
  onSelect?: (tab: AdminTab) => void;
  /** Runs when the entry for this screen is chosen again */
  onCurrent?: () => void;
}

interface NavGroupsProps extends NavProps {
  /** Runs when a link is followed */
  onLeave?: () => void;
  classes: { group: string; heading: string; item: string; active: string };
  iconSize: number;
  /** Given to the buttons as `${idPrefix}analytics`; only one of the menus may do this */
  idPrefix?: string;
  /** Names are shown as tooltips when only icons are visible */
  tooltips?: boolean;
}

export default function NavGroups({ current, role, online = true, onSelect, onCurrent, onLeave, classes, iconSize, idPrefix, tooltips }: NavGroupsProps) {
  const groups = GROUPS.map(group => ({
    ...group,
    items: group.items.filter(item => (item.roles?.includes(role) ?? role === 'super_admin') && (online || item.id === 'camps')),
  })).filter(group => group.items.length);

  return (
    <>
      {groups.map(group => (
        <div key={group.title} className={classes.group} role="group" aria-label={group.title}>
          <h2 className={classes.heading}>{group.title}</h2>
          {group.items.map(item => {
            const content = (
              <>
                <item.Icon size={iconSize} />
                <span>{item.label}</span>
              </>
            );
            const shared = {
              className: `${classes.item} ${current === item.id ? classes.active : ''}`,
              'aria-current': current === item.id ? ('page' as const) : undefined,
              title: tooltips ? item.label : undefined,
            };
            if (!('href' in item) && onSelect) {
              return (
                <button key={item.id} type="button" id={idPrefix && `${idPrefix}${item.id}`} {...shared} onClick={() => onSelect(item.id)}>
                  {content}
                </button>
              );
            }
            const follow = () => {
              if (current === item.id) onCurrent?.();
              onLeave?.();
            };
            return (
              <Link key={item.id} {...shared} href={'href' in item ? item.href : `/admin?tab=${item.id}`} onClick={follow}>
                {content}
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}
