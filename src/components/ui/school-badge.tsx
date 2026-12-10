import Image from "next/image";
import { cn } from "./cn";

/** School emblem (octagon + "Sai Kiran Charitable Trust" ribbon), for headers and small places. */
export function SchoolBadge({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <Image
      src="/logo-emblem.png"
      alt="Pravinkumar G. Vora School emblem"
      width={size}
      height={size}
      priority
      className={cn("shrink-0 object-contain", className)}
    />
  );
}

/** Full logo with the motto "Knowledge is Strength Supreme", for the login and landing pages. */
export function SchoolLogo({ width = 220, className }: { width?: number; className?: string }) {
  return (
    <Image
      src="/logo.png"
      alt="Pravinkumar G. Vora School logo: Knowledge is Strength Supreme, Sai Kiran Charitable Trust"
      width={width}
      height={Math.round((width * 769) / 900)}
      priority
      className={cn("shrink-0 object-contain", className)}
    />
  );
}
