'use client';

import Link from 'next/link';
import type { AdminTab } from './AdminShell';
import { IconActivity, IconBadge, IconChart, IconChat, IconEdit, IconHeart, IconKey, IconMap, IconQr, IconSettings, IconUsers } from './icons';

/** A section of the admin, or a link to a staff screen that lives outside it */
type Item = { label: string; Icon: typeof IconChart } & ({ id: AdminTab } | { href: string });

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
      { href: '/camp', label: 'Camps', Icon: IconMap },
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
      { href: '/camp/staff', label: 'Staff', Icon: IconBadge },
      { id: 'settings', label: 'Settings', Icon: IconSettings },
    ],
  },
];

interface NavGroupsProps {
  active: AdminTab;
  onSelect: (tab: AdminTab) => void;
  /** Runs when a link leaves the admin */
  onLeave?: () => void;
  classes: { group: string; heading: string; item: string; active: string };
  iconSize: number;
  /** Given to the buttons as `${idPrefix}analytics`; only one of the menus may do this */
  idPrefix?: string;
  /** Names are shown as tooltips when only icons are visible */
  tooltips?: boolean;
}

export default function NavGroups({ active, onSelect, onLeave, classes, iconSize, idPrefix, tooltips }: NavGroupsProps) {
  return (
    <>
      {GROUPS.map(group => (
        <div key={group.title} className={classes.group} role="group" aria-label={group.title}>
          <h2 className={classes.heading}>{group.title}</h2>
          {group.items.map(item => {
            const content = (
              <>
                <item.Icon size={iconSize} />
                <span>{item.label}</span>
              </>
            );
            const title = tooltips ? item.label : undefined;
            return 'href' in item ? (
              <Link key={item.href} href={item.href} className={classes.item} title={title} onClick={onLeave}>
                {content}
              </Link>
            ) : (
              <button
                key={item.id}
                type="button"
                id={idPrefix && `${idPrefix}${item.id}`}
                className={`${classes.item} ${active === item.id ? classes.active : ''}`}
                aria-current={active === item.id ? 'page' : undefined}
                title={title}
                onClick={() => onSelect(item.id)}
              >
                {content}
              </button>
            );
          })}
        </div>
      ))}
    </>
  );
}
