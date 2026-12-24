# Ideaven Interaction Guidelines

Defines the standard motion, state, and interaction patterns for all Ideaven
surfaces. This document is the single source of truth for how components
respond to user input — hover, focus, selected, active, pressed, disabled,
loading, success, and error states.

## Motion Primitives

All motion is built on the design tokens in `apps/web/src/app/globals.css`
(`--duration-*`, `--ease-*`) and implemented via
`apps/web/src/components/ui/motion-primitives.tsx`.

| Primitive | Purpose | Used in |
|-----------|---------|---------|
| `MotionButton` | Press feedback (scale 0.97 on tap) | `login-form.tsx` social sign-in buttons |
| `MotionListItem` | Hover lift + press for nav/list items | `site-header.tsx`, `dashboard-shell.tsx` |
| `MotionReveal` | Entrance fade + rise on mount | `first-visit-google-notification.tsx` |
| `MotionStagger` | Staggered container reveal | Available, not yet deployed |
| `MotionStaggerItem` | Child item in staggered reveal | Available, not yet deployed |

### Reduced motion

All primitives respect `prefers-reduced-motion`. When the user has reduced
motion enabled:
- `MotionButton` press scale is suppressed (no scale transform).
- `MotionListItem` hover lift is suppressed.
- `MotionReveal` mounts without translate-y animation (fade only).
- `MotionStagger` staggerChildren is set to 0.

No decorative animation runs without a functional purpose. Entrance reveals,
hover lifts, and press feedback are the only animated states.

## Component State Standards

Every interactive component must handle these states explicitly:

| State | Visual treatment | Applies to |
|-------|-----------------|------------|
| idle | Default appearance | All interactive elements |
| hover | Subtle background/lift change | Buttons, nav items, list items |
| focus | Visible focus ring (`focus-ring-violet`) | All focusable elements |
| selected / active | Highlighted background + accent text | Nav items, tabs, selected states |
| pressed | Scale down (0.97) on tap | Buttons, `MotionButton` |
| disabled | Opacity 60%, no pointer events | Buttons, form controls, links |
| loading | Spinner + disabled state | Submit buttons, save actions |
| success | Mint/green tint, check indicator | Form submissions, save confirmations |
| error | Red/border tint, error message | Form fields, failed actions |

## Component-by-Component Coverage

### Navigation

| Component | Hover | Focus | Selected | Pressed | Disabled | Loading | Success | Error |
|-----------|-------|-------|----------|---------|----------|---------|---------|-------|
| SiteHeader nav links | ✅ `MotionListItem` | ✅ focus-ring | ✅ aria-current | ✅ press scale | — | — | — | — |
| SiteHeader user menu items | ✅ `MotionListItem` | ✅ focus-ring | — | ✅ press scale | — | — | — | — |
| SiteHeader mobile menu | ✅ hover:bg-surface | ✅ focus-ring | — | — | — | — | — | — |
| DashboardShell NavList | ✅ `MotionListItem` | ✅ focus-ring | ✅ active bg | ✅ press scale | — | — | — | — |
| LanguageSwitcher | ✅ hover | ✅ focus-ring | ✅ active | — | — | — | — | — |
| ThemeToggle | ✅ hover | ✅ focus-ring | ✅ light/dark/system | — | — | — | — | — |

### Authentication

| Component | Hover | Focus | Selected | Pressed | Disabled | Loading | Success | Error |
|-----------|-------|-------|----------|---------|----------|---------|---------|-------|
| LoginForm submit button | ✅ hover:bg-surface | ✅ focus-ring | — | ✅ pending state | ✅ disabled:opacity-60 | ✅ pending spinner | ✅ success message | ✅ error alert |
| Social sign-in buttons | ✅ `MotionButton` | ✅ focus-ring-violet | — | ✅ scale 0.97 | — | — | — | — |
| Dev login button | ✅ hover:bg-surface | ✅ focus-ring | — | — | ✅ disabled:opacity-60 | ✅ pending | — | — |
| FormField (input) | — | ✅ focus-ring | — | — | — | — | — | ✅ invalid state |
| FormAlert | — | — | — | — | — | — | ✅ success tone | ✅ error tone |

### Dashboard

| Component | Hover | Focus | Selected | Pressed | Disabled | Loading | Success | Error |
|-----------|-------|-------|----------|---------|----------|---------|---------|-------|
| DashboardShell sidebar items | ✅ `MotionListItem` | ✅ focus-ring | ✅ active bg | ✅ press scale | — | — | — | — |
| ProjectCard | ✅ hover | ✅ focus-ring | — | — | — | — | — | — |
| DashboardContent save state | — | — | — | — | — | ✅ idle/sending/sent | ✅ sent | ✅ save failed |

### Settings

| Component | Hover | Focus | Selected | Pressed | Disabled | Loading | Success | Error |
|-----------|-------|-------|----------|---------|----------|---------|---------|-------|
| SettingsNav | ✅ hover | ✅ focus-ring | ✅ active | — | — | — | — | — |
| ProfileForm | — | ✅ focus-ring | — | — | — | ✅ pending | ✅ saved | ✅ error |
| ChangePasswordForm | — | ✅ focus-ring | — | — | — | ✅ pending | — | ✅ error |
| AppearanceSettings | ✅ hover | ✅ focus-ring | ✅ light/dark/system | — | — | — | — | — |

### Notifications

| Component | Hover | Focus | Selected | Pressed | Disabled | Loading | Success | Error |
|-----------|-------|-------|----------|---------|----------|---------|---------|-------|
| FirstVisitGoogleNotification | — | ✅ focus-ring (dismiss) | — | ✅ press (dismiss) | — | — | — | — |
| FormAlert | — | — | — | — | — | — | ✅ success | ✅ error |

### Builder / Runtime

| Component | Hover | Focus | Selected | Pressed | Disabled | Loading | Success | Error |
|-----------|-------|-------|----------|---------|----------|---------|---------|-------|
| BuildPanel | — | — | — | — | — | ✅ building | ✅ success | ✅ error |
| ExtensionStudio | — | — | — | — | — | ✅ saving | ✅ saved | ✅ error |
| SceneStage | — | — | — | — | — | — | — | ✅ RuntimeErrorBoundary |
| Viewport3D | ✅ select/move/rotate/scale | — | ✅ selected | — | — | — | — | — |

## Animation Principles

1. **Functional only**: No animation exists purely for decoration. Every motion
   communicates state change (press, hover, entrance, exit).
2. **Token-driven**: All durations and easings read from CSS custom properties
   in `globals.css`. Changing a token updates every surface.
3. **Reduced motion respected**: `prefers-reduced-motion` disables transforms
   and staggering; fades remain for entrance/exit.
4. **No layout thrashing**: Animations use `opacity` and `transform` only —
   never `width`, `height`, `top`, `left`, or properties that trigger layout.
5. **Performance**: The editor canvas (Blockly, 2D, 3D) does not wrap rendered
   nodes in motion primitives. Animation is limited to chrome (nav, dialogs,
   notifications) to avoid impacting runtime frame rates.

## Files

- `apps/web/src/components/ui/motion-primitives.tsx` — Primitive definitions
- `apps/web/src/app/globals.css` — Design tokens (`--duration-*`, `--ease-*`)
- `apps/web/src/components/auth/login-form.tsx` — MotionButton usage
- `apps/web/src/components/nav/site-header.tsx` — MotionListItem usage
- `apps/web/src/components/dashboard/dashboard-shell.tsx` — MotionListItem usage
- `apps/web/src/components/landing/first-visit-google-notification.tsx` — MotionReveal usage
