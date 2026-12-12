import {
  IconAward,
  IconBell,
  IconBook,
  IconCheck,
  IconClipboard,
  IconHome,
  IconImage,
  IconMegaphone,
  IconUser,
  IconUsers,
} from "@/components/ui/icons";
import type { NavKey } from "./nav";

export const NAV_ICONS: Record<NavKey, (p: { className?: string }) => React.ReactElement> = {
  home: IconHome,
  attendance: IconCheck,
  materials: IconBook,
  notices: IconMegaphone,
  profile: IconUser,
  results: IconAward,
  events: IconImage,
  alerts: IconBell,
  students: IconUsers,
  marks: IconClipboard,
};
