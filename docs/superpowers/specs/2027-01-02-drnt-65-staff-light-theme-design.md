# DRNT-65: light theme, side menu and mobile-first layout for staff screens

Status: draft, waiting for approval. 2 January 2027.

## Intent

Staff use the admin and camp screens, often on phones. Add a light theme they can switch to, keep the dark
theme as it is, and make every staff screen work well on a phone first.

The request began as "remove the AI-generated look". After seeing mockups, the decision was to keep the
current theme and wording, so no restyle of the dark theme is part of this work.

**Staff screens** here means: `/admin` (all nine sections), `/admin/login`, `/camp`, `/camp/reports` and
`/camp/staff`, with their dialogs and pop-ups.

## Goals

1. A light theme on all staff screens: "clean clinical" (white and grey, one teal, thin borders, flat).
2. A light/dark switch. With no saved choice, follow the phone's setting. Remember a choice on that device.
3. On phones, replace the scrolling bottom bar in admin with a menu button and side menu.
4. All staff screens are designed for phones first and work at any width.

## Not in scope

- The public guidebook, quiz, screening, start and developers pages. They must look exactly as today.
- Any change to wording, screening questions, weights or bands.
- Restyling the dark theme (glows, corners, spacing), except where a phone layout needs it.
- Changing the installed Camps app's splash and bar colour (`public/camp.webmanifest` stays dark).
- Saving the theme choice to a staff account. It is per device.

This would have failed, even if it "works": a public page changes colour; the dark theme looks different
after the conversion; camp staff without internet lose the theme or the camp screen; text in light theme is
hard to read.

## Approaches considered

| | Approach | Trade-off | |
|---|---|---|---|
| A | Shared colour settings (CSS variables) with a dark and a light value | Most conversion up front; new screens get both themes | **Chosen** |
| B | The same, on a wrapper around each staff screen | Contained, but page edges and pop-ups can stay dark | |
| C | A separate light stylesheet overriding classes | Quick start; every later change made twice | |

## Design

### Colour settings
- `app/globals.css` keeps today's values as the dark theme. Every colour typed directly into a staff
  stylesheet or component, and into `components/ui.module.css`, becomes a variable whose dark value is
  exactly the value it replaces. Includes gradients, glows and shadows.
- Components that also appear on staff screens are converted the same way: the QR pop-up (`QrModal`) and
  the floating buttons (`FloatingActions`).
- Public-only stylesheets are not touched. The three shared files above are why dark values must not move.

### Light values (starting point; adjust only to meet contrast)

| Setting | Value |
|---|---|
| Page / card / second surface | `#f5f6f7` / `#ffffff` / `#eef0f2` |
| Border / strong border | `#d9dde2` / `#b9c0c8` |
| Text / muted / dim | `#16181d` / `#555d68` / `#5f6772` |
| Primary / primary pressed | `#0f6e66` / `#0b564f` |
| Success / error / warning | `#146c37` / `#b3261e` / `#8a4b00` |
| Gradients, glows, glass blur, card shadows | flat colour or none |

Normal text must reach a contrast of 4.5:1 against its background.

### Where light applies
- Each staff screen's root element carries `data-staff`.
- Light values are set by a selector that needs both the chosen theme on `<html>` and a staff marker inside
  it (`:root[data-theme='light']:has([data-staff])`). Public pages have no marker, so nothing changes there
  and no clean-up is needed when moving between pages.
- A browser without `:has` support shows the dark theme.
- Native controls follow the theme (`color-scheme: light` in light only; dark is left as today).
- The camp print styles keep printing black on white.

### Choosing the theme
- `lib/theme.ts`: a pure function, saved choice and phone setting in, `light` or `dark` out. A missing or
  unreadable saved value means "follow the phone".
- A small inline script in the root layout sets `data-theme` before first paint, so there is no flash. It is
  part of the page, so the saved camp page works offline.
- While no choice is saved, a change of the phone's setting applies at once.
- If storage is blocked, the switch still works for the visit.

### Switch
A sun/moon icon button, at least 44px, with an accessible label, in the admin top bar and in the header of
each camp screen. The sign-in page follows the saved choice and has no switch.

### Charts
Charts take colours from JavaScript. Series, grid, text and tooltip colours come from the same colour
settings, and charts redraw when the theme changes.

### Phone navigation (below 768px)
- A menu button in the admin top bar opens a side menu with all nine sections; the bottom bar is removed.
- The top bar keeps menu, site name, refresh and theme. Camps, Staff, View guidebook and Sign out move into
  the side menu, so the bar is not crowded.
- The menu closes on choosing a section, tapping outside, the close button or Escape. Keyboard focus stays
  inside while open and returns to the menu button.
- The "Discard your unsaved changes?" check works as today.
- At 768px and wider, navigation is unchanged apart from the added switch.

### Mobile-first
Check every staff screen and dialog in both themes at 360, 390, 768 and 1280px:
- no sideways page scroll (wide tables scroll inside their own box);
- tap targets at least 44px;
- no clipped or overlapping text.

Fix what fails. New or rewritten CSS is written for the phone first, with `min-width` queries.

## Stages (one pull request each)

1. **Convert colours.** No visible change, checked by before/after screenshots of staff and public pages.
2. **Light theme and switch**, including charts and print.
3. **Side menu and mobile fixes.**

## Testing

- `lib/theme.ts` unit tests, listed in `tests/coverage-map.test.ts`.
- A test that staff stylesheets and components contain no typed-in colours, so new ones cannot slip in.
- A test that every colour setting has a light value and that the text pairs above meet 4.5:1.
- Update the `AdminShell` render test in `tests/admin-camp-users.test.ts` for the menu.
- `npm run check` before each stage is done. Run the build in a copy if `npm run dev` is running.
- Browser checks with sample data only, never real records.

## Left to the builder

Variable names, how charts are told to redraw, side menu animation (none with reduced motion), and how to
reach signed-in screens locally without real data.
