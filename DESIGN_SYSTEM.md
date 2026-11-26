# BolPay — Design System

## Principles
Calm surfaces, one strong brand colour, large readable money figures, and no decoration that looks like data. Unbuilt features say so.

## Colour tokens (`client/src/index.css`)

Components use semantic names only (`bg-surface`, `text-muted`, …).

| Token | Value | Use |
|---|---|---|
| `canvas` / `surface` / `subtle` | `#f5f7f5` / `#ffffff` / `#eef2f0` | Page, cards, hover and skeleton |
| `line` / `line-strong` | `#e1e7e4` / `#c9d3ce` | Dividers, control borders |
| `ink` / `muted` / `faint` | `#0f1d1a` / `#4f605a` / `#5f6e68` | Text, by emphasis |
| `brand` / `brand-strong` / `brand-soft` | `#0f766e` / `#115e59` / `#e3f3f0` | Actions, links, chart bars |
| `accent` (marigold) | `#f2a33a` | Active navigation, listening mic. Not used as text on white |
| `success`, `warning`, `danger` (+ `-soft`) | greens, ambers, reds | Status, always with an icon or words |
| `nav`, `nav-hover`, `nav-ink`, `nav-muted` | deep green set | Sidebar, mic panel, featured card, total bar |

Measured text contrast: ink 17.3, muted 6.7, faint 5.0, white on brand 5.5, success 6.3, warning 6.4, danger 5.8, nav-muted on nav 7.8 (all pass WCAG AA for normal text).

**Dark mode:** not implemented. The groundwork is that every colour is a `--bp-*` variable; a dark theme means redefining them under `[data-theme="dark"]`, adding a toggle, and checking the few fixed colours (toast error icon, status dot).

## Type
Plus Jakarta Sans (Latin) and Noto Sans Devanagari (Hindi), bundled with the app, so no request to a font service.
Page title `text-2xl` extrabold; card title `text-sm` bold; body `text-sm`; captions `text-xs`; money in tables uses tabular figures.

## Shape, depth and spacing
- Radius: controls `rounded-xl`, cards and popovers `rounded-2xl`, badges pill.
- Shadows: `shadow-card` (resting), `shadow-pop` (floating). Borders do most of the separation.
- Spacing: 4 px scale; card padding 20 px; grid gaps 12–16 px; page padding 16 / 24 / 32 px.

## Motion
Short fade on page change, press scale on buttons, mic pulse while listening, toast and success entrances. `prefers-reduced-motion` is respected.

## Charts
One measure per chart, single brand hue, thin bars with rounded tops, quiet grid, tooltip on hover, and a screen-reader table with the same numbers.

## Components (`client/src/components/ui`)

| Component | Notes |
|---|---|
| `Button`, `ButtonLink` | `primary`, `secondary`, `ghost`, `danger`; `sm`, `md`, `lg`; loading state |
| `Card`, `CardHeader`, `CardBody` | Standard container |
| `Field`, `TextInput`, `Select`, `SearchField` | `Field` links label and hint to the control |
| `Badge` | Five tones |
| `DataTable` | Columns, optional search, hidden caption, empty result row |
| `Dialog`, `ConfirmDialog` | Native `<dialog>`: focus trap and Escape |
| `Dropdown` | Disclosure panel; closes on Escape, outside click, navigation |
| `ToastProvider`, `useToast` | Success and error messages |
| `Skeleton`, `SkeletonRows` | Loading |
| `EmptyState`, `ErrorState` | Nothing yet / something failed, with retry |
| `PageHeader` | Title, description, breadcrumbs, actions |
| `StatCard` | Headline figure |

Phase 2 added field errors to `Field` (red border plus message linked to the control), `AuthLayout` for signed-out and setup screens, and `PasswordField` with show/hide.

## Writing
Plain words; say what happened and what to do. Never present demo or invented figures as shop data. Money uses `formatINR`.
