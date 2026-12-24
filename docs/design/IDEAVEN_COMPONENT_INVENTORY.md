# IDEAVEN Component Inventory

**Source of truth:** real components discovered in `apps/web/src/components`, `apps/web/src/app`, `packages/ui/src`, and `apps/web/src/lib/blockly/ideaven-blocks.ts`.  
**Branch:** `wip/ideaven-checkpoint` | **HEAD:** `7f98428`

Component IDs are **real** (file names, JSX component names, or Blockly block `type` values). No invented IDs.

Legend:
- **Impl. status:** `implemented` (renders + wired), `partial` (renders, limited wiring), `demo-only` (standalone playground), `ui-kit` (primitive in `@ideaven/ui`).
- **Icon source:** `custom` = hand-drawn SVG in `components/visuals/icons.tsx`; `lucide` = not yet installed (recommended); `none` = no icon.
- **Icon ID:** the actual exported function name (custom) or recommended Lucide identifier.

---

## 1. Main Website Navigation

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SiteHeader | Site header / top nav | Navigation | `components/nav/site-header.tsx` | IconMenu / IconClose | custom | IconMenu, IconClose | No | active, hover | Yes | Yes | Yes | implemented |
| Logo | Brand mark | Branding | `packages/ui/src/logo.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| LanguageSwitcher | EN / ID switcher | Navigation | `components/language-switcher.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| ThemeToggle | Theme switcher | Settings | `theme/theme-toggle.tsx` | inline SVG | custom | — | No | light/dark/system | Yes | Yes | Yes | implemented |
| Avatar | User avatar | User | `components/profile/avatar.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| NavLink (NAV_LINKS) | Learn / Explore / Community / Pricing / Create | Navigation | `components/nav/site-header.tsx` | — | — | — | No | active, hover | Yes | — | Yes | implemented |
| UserLink (USER_LINKS) | Home / Projects / Settings / Extensions | User menu | `components/nav/site-header.tsx` | — | — | — | No | active, hover | Yes | — | Yes | implemented |

## 2. Dashboard (Workspace Shell)

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| DashboardShell | Workspace sidebar + drawer | Layout | `components/dashboard/dashboard-shell.tsx` | IconHome / IconBlocks / IconTemplates / IconSettings / IconUsers / IconSignOut / IconMenu / IconClose | custom | various | No | active, hover | Yes | Yes | Yes | implemented |
| NavList (NAV_ITEMS) | Home / Projects / Templates / Extensions / Community / Settings | Navigation | `components/dashboard/dashboard-shell.tsx` | various | custom | various | No | active, hover | Yes | — | Yes | implemented |
| UserBlock | User block in sidebar | User | `components/dashboard/dashboard-shell.tsx` | IconSignOut | custom | IconSignOut | No | dev-mode badge | — | — | Yes | implemented |
| DashboardContent | Workspace home (welcome, create, recent, extensions) | Dashboard | `components/dashboard/dashboard-content.tsx` | IconPlus / IconRun | custom | IconPlus, IconRun | Yes (block stack) | empty, loading, error, has-projects | Yes | — | Yes | implemented |
| ProjectCard | Project card | Dashboard | `components/dashboard/project-card.tsx` | — | — | — | No | — | Yes | — | Yes | implemented |
| TemplateGallery | Template gallery | Dashboard | `components/dashboard/template-gallery.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| WorkspacePlaceholder | Empty state | Dashboard | `components/dashboard/workspace-placeholder.tsx` | — | — | — | Yes | empty | — | — | Yes | implemented |
| Modal (dashboard) | Dashboard modal | UI | `components/dashboard/modal.tsx` | — | — | — | No | open/closed | — | — | Yes | implemented |

## 3. App Builder

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| DeviceFrame | Device frame (phone/tablet/desktop) | Builder | `components/builder/device-frame.tsx` | IconPhone / IconGrid / IconAppWindow | custom/lucide | builder.device.* | No | — | Yes (title) | Yes | Yes | implemented |
| Viewport | Builder viewport | Builder | `components/builder/viewport.tsx` | — | — | — | No | — | — | — | Yes | implemented |

## 4. Blockly / Visual Programming

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| BlocklyMode | Blockly editor mode (Visual/Code/Preview/Build/AI) | Blockly | `components/blockly/blockly-mode.tsx` | — | — | — | No | idle/saving/saved/error, out-of-sync | Yes | Yes | Yes | implemented |
| BlocklyWorkspace | Blockly workspace (WorkspaceSvg) | Blockly | `components/blockly/blockly-workspace.tsx` | — | — | — | No | loading, ready, theme dark/light | Yes | — | Yes | implemented |
| ideaven_on_start | On start | Blockly block (event) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes (tooltip) | — | implemented |
| ideaven_on_click | On component click | Blockly block (event) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_on_key | On key pressed | Blockly block (event) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_text | Set text | Blockly block (app UI) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_navigate | Navigate to screen | Blockly block (app UI) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_var | Set variable | Blockly block (data) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_get_var | Get variable | Blockly block (data) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_change_score | Change score | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_score | Set score | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_get_score | Get score | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_position | Set position (2D) | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_visible | Set visible (2D) | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_rotation | Set rotation (2D) | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_size | Set size (2D) | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_color | Set color (2D) | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_move | Move (2D) | Blockly block (2D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_position3 | Set position (3D) | Blockly block (3D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_rotation3 | Set rotation (3D) | Blockly block (3D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_scale3 | Set scale (3D) | Blockly block (3D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_move3 | Move (3D) | Blockly block (3D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_visible3 | Set visible (3D) | Blockly block (3D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_color3 | Set color (3D) | Blockly block (3D game) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_camera_position | Set camera position | Blockly block (3D) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_camera_fov | Set camera FOV | Blockly block (3D) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_light_intensity | Set light intensity | Blockly block (3D) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_light_color | Set light color | Blockly block (3D) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_light_enabled | Set light enabled | Blockly block (3D) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_tinydb_store | TinyDB store | Blockly block (storage) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_tinydb_delete | TinyDB delete | Blockly block (storage) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_tinydb_clear | TinyDB clear | Blockly block (storage) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_file_read | File read text | Blockly block (storage) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_file_download | File download | Blockly block (storage) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_web_get | Web GET | Blockly block (connectivity) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_web_post | Web POST | Blockly block (connectivity) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_player_command | Player command | Blockly block (media) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_player_volume | Player volume | Blockly block (media) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_clouddb_subscribe | CloudDB subscribe | Blockly block (CloudDB) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_clouddb_unsubscribe | CloudDB unsubscribe | Blockly block (CloudDB) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_clouddb_store | CloudDB store | Blockly block (CloudDB) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_clouddb_get | CloudDB get | Blockly block (CloudDB) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_clouddb_delete | CloudDB delete | Blockly block (CloudDB) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_clouddb_has | CloudDB has | Blockly block (CloudDB) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_webdb_read | WebDB read | Blockly block (WebDB) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_webdb_write | WebDB write | Blockly block (WebDB) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_bt_request | Bluetooth request | Blockly block (Bluetooth) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_bt_connect | Bluetooth connect | Blockly block (Bluetooth) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_bt_disconnect | Bluetooth disconnect | Blockly block (Bluetooth) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_bt_read | Bluetooth read | Blockly block (Bluetooth) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_bt_write | Bluetooth write | Blockly block (Bluetooth) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_bt_subscribe | Bluetooth subscribe | Blockly block (Bluetooth) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_bt_unsubscribe | Bluetooth unsubscribe | Blockly block (Bluetooth) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_bt_server_start | Bluetooth server start | Blockly block (Bluetooth) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_apply_force3 | Apply force (3D) | Blockly block (3D physics) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_apply_impulse3 | Apply impulse (3D) | Blockly block (3D physics) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_velocity3 | Set velocity (3D) | Blockly block (3D physics) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_mass3 | Set mass (3D) | Blockly block (3D physics) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_friction3 | Set friction (3D) | Blockly block (3D physics) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_restitution3 | Set restitution (3D) | Blockly block (3D physics) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| ideaven_set_gravity3 | Set world gravity (3D) | Blockly block (3D physics) | `lib/blockly/ideaven-blocks.ts` | — | — | — | No | — | — | Yes | — | implemented |
| Built-in Blockly categories | Logic / Loops / Math / Text / Lists / Variables / Functions | Blockly (built-in) | `lib/blockly/ideaven-blocks.ts` (`buildToolbox`) | — | — | — | No | — | — | — | — | implemented |
| BuildPanel | Build panel | Blockly / Builder | `components/build/build-panel.tsx` | — | — | — | No | building/success/error | Yes | — | Yes | implemented |

## 5. 2D Game Engine

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SceneStage | 2D scene runtime (physics, collision, animation, particles) | 2D Engine | `components/runtime/scene-stage.tsx` | — | — | — | No | run/pause/restart, gravity/collision | — | — | Yes | implemented |
| LiveApp | Live app runtime | Runtime | `components/runtime/live-app.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| RuntimeErrorBoundary | Runtime error boundary | Runtime | `components/runtime/runtime-error-boundary.tsx` | — | — | — | No | error | — | — | Yes | implemented |
| RuntimeNode | Runtime node | Runtime | `components/runtime/runtime-node.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| CollisionScriptBlocks | Demo script blocks (landing) | Visuals | `components/visuals/script-blocks.tsx` | IconBolt | custom | IconBolt | No | — | — | — | Yes | implemented |

## 6. 3D Game Engine

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Viewport3D | 3D viewport (editor + runtime, gizmos, physics, animation) | 3D Engine | `components/runtime/viewport-3d.tsx` | IconCube3D | custom | IconCube3D | No | editor/runtime, select/move/rotate/scale | Yes | — | Yes | implemented |

## 7. Asset Manager

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SpriteEditor | Sprite editor / asset studio | Asset Manager | `components/asset-studio/sprite-editor.tsx` | — | — | — | No | — | — | — | Yes | implemented |

## 8. AI Assistant

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| AI view (in BlocklyMode) | AI assistant | AI Assistant | `components/blockly/blockly-mode.tsx` (view "ai") | IconSparkle | custom | IconSparkle | No | — | — | Yes | Yes | implemented |

## 9. Project Management

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ProjectCard | Project card | Project Management | `components/dashboard/project-card.tsx` | — | — | — | No | — | Yes | — | Yes | implemented |
| DashboardContent (projects section) | Recent projects | Project Management | `components/dashboard/dashboard-content.tsx` | — | — | — | No | empty/has-projects | — | — | Yes | implemented |

## 10. Developer Tools

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ExtensionStudio | Extension Studio (manifest/source/docs/versions/build) | Developer Tools | `components/extensions/extension-studio.tsx` | IconTemplates | custom | IconTemplates | No | draft/published, saving | Yes | Yes | Yes | implemented |
| VersionsPanel | Extension versions | Developer Tools | `components/extensions/extension-studio.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| BuildPanel (extensions) | Extension build panel | Developer Tools | `components/extensions/build-panel.tsx` | — | — | — | No | building/success/error | — | — | Yes | implemented |

## 11. User Settings

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| SettingsNav | Settings section switcher | Settings | `components/settings/settings-nav.tsx` | — | — | — | No | active | Yes | — | Yes | implemented |
| ProfileForm | Profile edit form | Settings | `components/settings/profile-form.tsx` | — | — | — | No | pending/saved/error | Yes | — | Yes | implemented |
| AccountInfo | Account info | Settings | `components/settings/account-info.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| CreditHistory | AI credit history | Settings | `components/settings/credit-history.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| ChangePasswordForm | Change password | Settings | `components/settings/change-password-form.tsx` | — | — | — | No | pending/error | Yes | — | Yes | implemented |
| SecurityIdentity | Email & sign-in identity | Settings | `components/settings/security-identity.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| AppearanceSettings | Theme setting | Settings | `components/settings/appearance-settings.tsx` | — | — | — | No | light/dark/system | Yes | — | Yes | implemented |
| Avatar | Avatar | Profile | `components/profile/avatar.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| ProfileContent | Profile content | Profile | `components/profile/profile-content.tsx` | — | — | — | No | — | — | — | Yes | implemented |

## 12. Authentication

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| LoginForm | Login form | Authentication | `components/auth/login-form.tsx` | — | — | — | No | idle/pending/error | Yes | — | Yes | implemented |
| RegisterForm | Register form | Authentication | `components/auth/register-form.tsx` | — | — | — | No | idle/pending/error | Yes | — | Yes | implemented |
| ForgotPasswordForm | Forgot password | Authentication | `components/auth/forgot-password-form.tsx` | — | — | — | No | idle/pending/error | Yes | — | Yes | implemented |
| ResetPasswordForm | Reset password | Authentication | `components/auth/reset-password-form.tsx` | — | — | — | No | idle/pending/error | Yes | — | Yes | implemented |
| VerifyEmailContent | Verify email | Authentication | `components/auth/verify-email-content.tsx` | — | — | — | No | verified/expired/invalid | — | — | Yes | implemented |
| AuthShell | Auth page shell | Authentication | `components/auth/auth-shell.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| LocalizedAuthShell | Localized auth shell | Authentication | `components/auth/localized-auth-shell.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| FormAlert | Form alert (error/success) | Authentication / UI | `components/auth/form-alert.tsx` | — | — | — | No | error/success | — | — | Yes | implemented |
| FormField | Form field | Authentication / UI | `components/auth/form-field.tsx` | — | — | — | No | invalid | — | — | Yes | implemented |
| StartRedirect | Start redirect | Authentication | `components/auth/start-redirect.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| AuthProvider | Auth context provider | Authentication | `auth/auth-provider.tsx` | — | — | — | No | loading/authenticated/unauthenticated | — | — | Yes | implemented |
| RequireAuth | Auth guard | Authentication | `auth/require-auth.tsx` | — | — | — | No | loading/authenticated/unauthenticated | — | — | Yes | implemented |

## 13. Notifications

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| FormAlert | Inline form alert | Notifications | `components/auth/form-alert.tsx` | — | — | — | No | error/success | — | — | Yes | implemented |
| DashboardContent save state | Saving / saved / save failed | Notifications | `components/dashboard/dashboard-content.tsx` | — | — | — | No | idle/sending/sent | — | — | Yes | implemented |
| ExtensionStudio notice / saving | Save state | Notifications | `components/extensions/extension-studio.tsx` | — | — | — | No | idle/saving/saved/error | — | — | Yes | implemented |

## 14. Dialogs, Dropdowns, Context Menus, Toolbars, Inspectors, Secondary Controls

| Component ID | Label | Category | Location | Icon | Icon source | Icon ID | Custom illus. | States | Hover anim. | Tooltip | Mobile | Impl. status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| DropdownMenu | ⋯ actions dropdown | UI | `components/dashboard/menu.tsx` | IconMore | custom | IconMore | No | open/closed, disabled | Yes | Yes (aria-label) | Yes | implemented |
| Button | Primary/secondary/ghost button | UI kit | `packages/ui/src/button.tsx` | — | — | — | No | active/hover/disabled/loading | Yes | — | Yes | implemented |
| ButtonLink | Button as link | UI kit | `packages/ui/src/button.tsx` | — | — | — | No | active/hover/disabled | Yes | — | Yes | implemented |
| Chip | Small tone chip | UI kit | `packages/ui/src/chip.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| Container | Layout container | UI kit | `packages/ui/src/container.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| SectionHeader | Section header (index+kicker+title+lead) | UI kit | `packages/ui/src/section-header.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| Block | Rounded command block motif | Visuals | `components/visuals/block.tsx` | — | — | — | Yes | — | — | — | Yes | implemented |
| BlockInput | Value slot inside block | Visuals | `components/visuals/block.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| Icon* (35 icons) | Hand-drawn icon set | Visuals | `components/visuals/icons.tsx` | — | custom | various | No | filled/stroke | — | — | Yes | implemented |
| Code | Code visual | Visuals | `components/visuals/code.tsx` | IconCode | custom | IconCode | No | — | — | — | Yes | implemented |
| CreationPreview | Creation preview | Visuals | `components/visuals/creation-preview.tsx` | — | — | — | Yes | — | — | — | Yes | implemented |
| MiniArt | Mini art | Visuals | `components/visuals/mini-art.tsx` | — | — | — | Yes | — | — | — | Yes | implemented |
| FooterGate | Footer gate | Footer | `components/footer/footer-gate.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| SiteFooter | Site footer | Footer | `components/footer/site-footer.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| Hero | Landing hero | Landing | `components/landing/hero.tsx` | — | — | — | Yes | — | — | — | Yes | implemented |
| EditorVisual | Editor visual | Hero | `components/hero/editor-visual.tsx` | — | — | — | Yes | — | — | — | Yes | implemented |
| AnnouncementStrip | Announcement strip | Landing | `components/landing/announcement-strip.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| BuildPipeline | Build pipeline | Landing | `components/landing/build-pipeline.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| GameShowcase | Game showcase | Landing | `components/landing/game-showcase.tsx` | — | — | — | Yes | — | — | — | Yes | implemented |
| PlatformFeatures | Platform features | Landing | `components/landing/platform-features.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| Showcase3D | 3D showcase | Landing | `components/landing/showcase-3d.tsx` | IconCube3D | custom | IconCube3D | Yes | — | — | — | Yes | implemented |
| WorkspaceDashboard | Workspace dashboard (landing) | Landing | `components/landing/workspace-dashboard.tsx` | — | — | — | Yes | — | — | — | Yes | implemented |
| AI demo section | AI demo | Sections | `components/sections/ai-demo.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| AI section | AI | Sections | `components/sections/ai.tsx` | IconSparkle | custom | IconSparkle | No | — | — | — | Yes | implemented |
| CompactRemixButton | Compact remix | Community | `components/community/compact-remix-button.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| PostDetail | Post detail | Community | `components/community/post-detail.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| ProjectDiscussions | Project discussions | Community | `components/community/project-discussions.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| ProjectThumb | Project thumb | Community | `components/community/project-thumb.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| RemixButton | Remix button | Community | `components/community/remix-button.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| CreditPurchaseModal | Credit purchase modal | Credits | `components/credits/credit-purchase-modal.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| PlaceholderPage | Placeholder page | UI | `components/placeholder-page.tsx` | — | — | — | No | — | — | — | Yes | implemented |
| Reveal | Scroll reveal | UI | `components/reveal.tsx` | — | — | — | No | — | — | — | Yes | implemented |

---

**Inventory totals (real components only):**
- Total component entries (UI + pages + blocks): ~135
- Blockly custom blocks: 53 (including built-in category references)
- Components with custom icons: 35 (all in `components/visuals/icons.tsx`)
- Components WITHOUT icons: ~100 (majority of dashboard/builder/settings/auth components use text-only or no icon)
- i18n locales: `en`, `id`
- Theme modes: light, dark, system

## Icon Coverage Audit (BATCH 7.11.2)

### Icon Registry (`apps/web/src/icons/icon-registry.tsx`)
- **ICON_MAP entries:** 79 across 16 categories
- **Custom hand-drawn icons:** 35 (from `components/visuals/icons.tsx`)
- **Lucide icons:** 32
- **Social provider icons:** 5 (Google, Facebook, Discord, GitHub, GitLab)
- **`getIcon()` lookups in production code:** 0 — components import specific icons directly, not via the map

### Components importing from icon-registry (6 files)
| File | Icons imported |
|------|---------------|
| `components/auth/login-form.tsx` | IconGoogle, IconFacebook, IconDiscord, IconGithub, IconGitlab |
| `components/auth/form-field.tsx` | IconEye |
| `components/nav/site-header.tsx` | IconClose, IconMenu |
| `components/landing/first-visit-google-notification.tsx` | IconGoogle |
| `components/dashboard/dashboard-content.tsx` | IconPlus, IconRun |
| `components/dashboard/dashboard-shell.tsx` | IconBlocks, IconClose, IconHome, IconMenu, IconSettings, IconSignOut, IconTemplates, IconUsers |
| `app/builder/[id]/builder/canvas.tsx` | IconAppWindow, IconGrid, IconPhone |
| `app/builder/[id]/builder/preview-mode.tsx` | IconAppWindow, IconGrid, IconPhone, IconSettings |

### Coverage by category
| Category | ICON_MAP entries | Used by components | Coverage |
|----------|-----------------|-------------------|----------|
| Main navigation | 5 | SiteHeader | 40% |
| Dashboard / workspace | 7 | DashboardShell | 100% |
| App Builder | 7 | canvas.tsx, preview-mode.tsx (device presets) | 57% |
| Blockly | 5 | None | 0% |
| 2D Game Engine | 4 | None | 0% |
| 3D Game Engine | 2 | Viewport3D | 50% |
| Asset Manager | 2 | None | 0% |
| AI Assistant | 2 | AI section | 50% |
| Project Management | 6 | None | 0% |
| Developer Tools | 2 | None | 0% |
| User Settings | 4 | None | 0% |
| Authentication | 10 | LoginForm, form-field, notification | 50% |
| Notifications | 3 | None | 0% |
| Landing / hero | 2 | None | 0% |
| Community | 3 | None | 0% |
| UI kit | 15 | None | 0% |
| **Overall** | **79** | **~19 unique icons used** | **~5% of ~135 components** |

### Gap: `motion-primitives.tsx` prefers-reduced-motion
`motion-primitives.tsx` documents `prefers-reduced-motion` support in comments but `MotionButton`, `MotionListItem`, `MotionReveal`, and `MotionStagger` always animate regardless of user preference. No actual reduction logic is implemented.
