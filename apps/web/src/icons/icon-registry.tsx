import type { SVGProps } from "react";
import * as Lucide from "lucide-react";

// Custom hand-drawn icons (brand identity) — imported then re-exported so they
// are also usable as values in ICON_MAP below.
import {
  IconRun,
  IconPause,
  IconStop,
  IconSparkle,
  IconBolt,
  IconBlocks,
  IconCode,
  IconArrowRight,
  IconArrowUpRight,
  IconMenu,
  IconClose,
  IconCheck,
  IconEye,
  IconLoop,
  IconGamepad,
  IconCube3D,
  IconAppWindow,
  IconPen,
  IconShare,
  IconHome,
  IconTemplates,
  IconUsers,
  IconSettings,
  IconImage,
  IconHistory,
  IconSignOut,
  IconPlus,
  IconSearch,
  IconMore,
  IconTrash,
  IconCopy,
  IconArchive,
  IconRestore,
  IconChevronLeft,
  IconClock,
} from "@/components/visuals/icons";

export {
  IconRun,
  IconPause,
  IconStop,
  IconSparkle,
  IconBolt,
  IconBlocks,
  IconCode,
  IconArrowRight,
  IconArrowUpRight,
  IconMenu,
  IconClose,
  IconCheck,
  IconEye,
  IconLoop,
  IconGamepad,
  IconCube3D,
  IconAppWindow,
  IconPen,
  IconShare,
  IconHome,
  IconTemplates,
  IconUsers,
  IconSettings,
  IconImage,
  IconHistory,
  IconSignOut,
  IconPlus,
  IconSearch,
  IconMore,
  IconTrash,
  IconCopy,
  IconArchive,
  IconRestore,
  IconChevronLeft,
  IconClock,
};

// Lucide icons available in this version.
export const IconMail = Lucide.Mail;
export const IconPhone = Lucide.Phone;
export const IconLock = Lucide.Lock;
export const IconUnlock = Lucide.Unlock;
export const IconBell = Lucide.Bell;
export const IconDownload = Lucide.Download;
export const IconUpload = Lucide.Upload;
export const IconExternalLink = Lucide.ExternalLink;
export const IconRefreshCw = Lucide.RefreshCw;
export const IconCheckCircle = Lucide.CheckCircle;
export const IconAlertCircle = Lucide.AlertCircle;
export const IconInfo = Lucide.Info;
export const IconHelpCircle = Lucide.HelpCircle;
export const IconBookOpen = Lucide.BookOpen;
export const IconGraduationCap = Lucide.GraduationCap;
export const IconRocket = Lucide.Rocket;
export const IconLayers = Lucide.Layers;
export const IconGrid = Lucide.Grid;
export const IconList = Lucide.List;
export const IconKanban = Lucide.Kanban;
export const IconShield = Lucide.Shield;
export const IconCheckCheck = Lucide.CheckCheck;
export const IconUserPlus = Lucide.UserPlus;
export const IconFolder = Lucide.Folder;
export const IconShieldCheck = Lucide.ShieldCheck;
export const IconPlay = Lucide.Play;
export const IconSquare = Lucide.Square;
export const IconRotateCcw = Lucide.RotateCcw;
export const IconSun = Lucide.Sun;
export const IconMousePointer = Lucide.MousePointer;
export const IconMove3d = Lucide.Move3d;
export const IconMaximize = Lucide.Maximize;
export const IconMaximize2 = Lucide.Maximize2;
export const IconMagnet = Lucide.Magnet;
export const IconTarget = Lucide.Target;
export const IconTablet = Lucide.Tablet;

// Social provider icons (not in Lucide). Brand-colored, 24x24 stroke icons
// matching the hand-drawn stroke language of the custom set.
export function IconGoogle(props: IconProps) {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M22 5.6a10.4 10.4 0 0 0-2-3.6c-2.6-1.2-5.5-1.8-8.4-1.8s-5.8.6-8.4 1.8c-2 1-3.6 2.5-4.7 4.4l-1.6-1.6C4.5 3.3 6.6 2 9 2s4.5 1.3 6 3.4c1.6 2.2 2.4 4.9 2.1 7.7h-3v-3.2c0-.4-.1-.8-.2-1.2-1.3-2.4-3.6-3.8-6.3-3.8-1.7 0-3.3.6-4.5 1.6L1.8 11.2c1.6 1.4 3.6 2.2 5.7 2.2 1 0 2-.2 2.9-.6v3.2h3c.3 0 .7-.1 1-.3 1-1 1.5-2.4 1.2-3.8z" />
    </svg>
  );
}

export function IconFacebook(props: IconProps) {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

export function IconDiscord(props: IconProps) {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M12 22c5.5 0 10-4.5 10-10S17.5 2 12 2 2 6.5 2 12s4.5 10 10 10zM7.5 8c-.4 0-.8.1-1.1.3-.3.2-.5.6-.5 1s.2.8.5 1c.3.2.7.3 1.1.3.4 0 .8-.1 1.1-.3.3-.2.5-.6.5-1s-.2-.8-.5-1c-.3-.2-.7-.3-1.1-.3m9 0c-.4 0-.8.1-1.1.3-.3.2-.5.6-.5 1s.2.8.5 1c.3.2.7.3 1.1.3.4 0 .8-.1 1.1-.3.3-.2.5-.6.5-1s-.2-.8-.5-1c-.3-.2-.7-.3-1.1-.3m-4.5 9c-.6 0-1.1-.2-1.5-.7-.4-.4-.6-1-.6-1.6s.2-1.2.6-1.6c.4-.4 1-.7 1.5-.7.6 0 1.1.2 1.5.7.4.4.6 1 .6 1.6s-.2 1.2-.6 1.6c-.4.4-.9.7-1.5.7m4.5 0c-.6 0-1.1-.2-1.5-.7-.4-.4-.6-1-.6-1.6s.2-1.2.6-1.6c.4-.4 1-.7 1.5-.7.6 0 1.1.2 1.5.7.4.4.6 1 .6 1.6s-.2 1.2-.6 1.6c-.4.4-.9.7-1.5.7" />
    </svg>
  );
}

export function IconGithub(props: IconProps) {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.8c0-3.3-3-6-6-6s-6 2.7-6 6v3.8c0 .2-.1.4-.2.6M19 16h-2M7 16h2m12-4c0-1.8-.9-3.5-2.3-4.6-.3-.2-.5-.5-.5-.9 0-.6.2-1.2.7-1.6.4-.4 1-.6 1.6-.6.6 0 1.2.2 1.6.6.4.4.6 1 .6 1.6 0 .6-.2 1.2-.7 1.6-.3.2-.6.5-.9.5-1.4 1.1-2.3 2.8-2.3 4.6zM12 4.5c-3 1-5 4-5 7.5 0 .2.1.5.2.7.1.3.3.6.6.9.3.4.8.6 1.3.6.6 0 1.2-.2 1.6-.6.4-.4.6-1 .6-1.6 0-.6-.2-1.2-.7-1.6-.3-.2-.6-.5-.9-.5" />
    </svg>
  );
}

export function IconGitlab(props: IconProps) {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M22 13v-2c0-1.1-.9-2-2-2h-3v-2c0-1.1-.9-2-2-2H9c-1.1 0-2 .9-2 2v2H6c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h3v2c0 1.1.9 2 2 2h3c1.1 0 2-.9 2-2v-2h3c1.1 0 2-.9 2-2zM12 2c-3.3 0-6 2.7-6 6s2.7 6 6 6 6-2.7 6-6-2.7-6-6-6z" />
    </svg>
  );
}

export type IconProps = SVGProps<SVGSVGElement> & { size?: number };

// Component ID → icon component mapping. Single source of truth for which
// icon represents which UI component. Keys are the real component IDs from
// docs/design/IDEAVEN_COMPONENT_INVENTORY.md.
export const ICON_MAP: Record<string, React.ComponentType<IconProps>> = {
  // Main navigation
  "nav.menu": IconMenu,
  "nav.close": IconClose,
  "nav.home": IconHome,
  "nav.search": IconSearch,
  "nav.more": IconMore,
  // Dashboard / workspace
  "dash.home": IconHome,
  "dash.projects": IconAppWindow,
  "dash.templates": IconTemplates,
  "dash.extensions": IconBlocks,
  "dash.community": IconUsers,
  "dash.settings": IconSettings,
  "dash.signout": IconSignOut,
  // App Builder
  "builder.run": IconRun,
  "builder.pause": IconPause,
  "builder.stop": IconStop,
  "builder.device.phone": IconPhone,
  "builder.device.tablet": IconTablet,
  "builder.device.desktop": IconAppWindow,
  "builder.device.custom": IconSettings,
  // Blockly
  "blockly.mode.visual": IconBlocks,
  "blockly.mode.code": IconCode,
  "blockly.mode.preview": IconPlay,
  "blockly.mode.build": IconRocket,
  "blockly.mode.ai": IconSparkle,
  // 2D Game Engine
  "engine2d.gamepad": IconGamepad,
  "engine2d.run": IconPlay,
  "engine2d.pause": IconPause,
  "engine2d.stop": IconStop,
  // 3D Game Engine
  "engine3d.cube": IconCube3D,
  "engine3d.editor": IconAppWindow,
  "engine3d.select": IconMousePointer,
  "engine3d.move": IconMove3d,
  "engine3d.rotate": IconRotateCcw,
  "engine3d.scale": IconMaximize2,
  "engine3d.snap": IconMagnet,
  "engine3d.grid": IconGrid,
  "engine3d.colliders": IconShield,
  "engine3d.frame-selected": IconTarget,
  "engine3d.frame-all": IconMaximize,
  "engine3d.reset-view": IconRotateCcw,
  // Asset Manager
  "asset.image": IconImage,
  "asset.folder": IconFolder,
  // AI Assistant
  "ai.sparkle": IconSparkle,
  "ai.help": IconHelpCircle,
  // Project Management
  "project.archive": IconArchive,
  "project.copy": IconCopy,
  "project.edit": IconPen,
  "project.restore": IconRestore,
  "project.delete": IconTrash,
  "project.plus": IconPlus,
  // Developer Tools
  "ext.plus": IconPlus,
  "ext.build": IconRocket,
  // User Settings
  "settings.profile": IconUsers,
  "settings.security": IconShield,
  "settings.appearance": IconSun,
  "settings.password": IconLock,
  // Authentication
  "auth.google": IconGoogle,
  "auth.facebook": IconFacebook,
  "auth.discord": IconDiscord,
  "auth.github": IconGithub,
  "auth.gitlab": IconGitlab,
  "auth.eye": IconEye,
  "auth.mail": IconMail,
  "auth.phone": IconPhone,
  "auth.lock": IconLock,
  "auth.check": IconCheck,
  // Notifications
  "notify.bell": IconBell,
  "notify.download": IconDownload,
  "notify.upload": IconUpload,
  // Landing / hero
  "hero.arrow": IconArrowRight,
  "hero.arrow.up.right": IconArrowUpRight,
  // Community
  "community.post": IconPlus,
  "community.external": IconExternalLink,
  "community.trash": IconTrash,
  // UI kit
  "ui.more": IconMore,
  "ui.chevron.left": IconChevronLeft,
  "ui.clock": IconClock,
  "ui.refresh": IconRefreshCw,
  "ui.check.circle": IconCheckCircle,
  "ui.alert.circle": IconAlertCircle,
  "ui.info": IconInfo,
  "ui.book": IconBookOpen,
  "ui.graduation": IconGraduationCap,
  "ui.shield": IconShield,
  "ui.check.check": IconCheckCheck,
  "ui.user.plus": IconUserPlus,
  "ui.grid": IconGrid,
  "ui.list": IconList,
  "ui.kanban": IconKanban,
};

// Typed icon IDs — the union of every key in ICON_MAP. Using this type for
// call sites prevents typos and makes registry changes surface as type errors.
export type IconId = keyof typeof ICON_MAP;

// Lookup an icon component by typed component ID. Falls back to IconMore when
// not found so callers always get a renderable component.
export function getIcon(id: IconId): React.ComponentType<IconProps> {
  return ICON_MAP[id] ?? IconMore;
}
