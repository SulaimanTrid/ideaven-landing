import type { CSSProperties, SVGProps } from "react";
import * as Lucide from "lucide-react";

import googleIcon from "@iconify-icons/logos/google-icon";
import facebookLogo from "@iconify-icons/logos/facebook";
import discordIcon from "@iconify-icons/logos/discord-icon";
import githubIcon from "@iconify-icons/logos/github-icon";
// GitLab's square tanuki mark (not the wide 512×111 wordmark, which could
// never sit centered in a square OAuth button). Preserves its intrinsic ratio.
import gitlabLogo from "@iconify-icons/logos/gitlab-icon";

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
// Every OAuth brand icon renders as a block-level SVG that keeps its intrinsic
// aspect ratio and never adds baseline whitespace inside its fixed-size box.
function brandIconProps(className: string | undefined) {
  return {
    className: ["block shrink-0", className].filter(Boolean).join(" "),
    preserveAspectRatio: "xMidYMid meet" as const,
  };
}

type BrandIconData = { body: string; width?: number; height?: number };

/**
 * Renders a bundled Iconify brand icon as a real inline SVG. This avoids the
 * Iconify React placeholder <span> during SSR (which caused empty icon boxes
 * before hydration) and guarantees the exact viewBox + preserveAspectRatio
 * that keeps each logo centred in its fixed-size box.
 */
function BrandIcon({ icon, size = 16, className, style }: { icon: BrandIconData; size?: number; className?: string; style?: CSSProperties }) {
  const w = icon.width ?? 24;
  const h = icon.height ?? 24;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${w} ${h}`}
      style={style}
      aria-hidden="true"
      focusable="false"
      {...brandIconProps(className)}
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  );
}

export function IconGoogle(props: IconProps) {
  const { size = 16, className, style } = props;
  return <BrandIcon icon={googleIcon} size={size} style={style} className={className} />;
}

export function IconFacebook(props: IconProps) {
  const { size = 16, className, style } = props;
  return <BrandIcon icon={facebookLogo} size={size} style={style} className={className} />;
}

export function IconDiscord(props: IconProps) {
  const { size = 16, className, style } = props;
  return <BrandIcon icon={discordIcon} size={size} style={style} className={className} />;
}

export function IconGithub(props: IconProps) {
  const { size = 16, className, style } = props;
  return <BrandIcon icon={githubIcon} size={size} style={style} className={className} />;
}

export function IconGitlab(props: IconProps) {
  const { size = 16, className, style } = props;
  return <BrandIcon icon={gitlabLogo} size={size} style={style} className={className} />;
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
