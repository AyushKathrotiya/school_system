import { cn } from "./cn";

/**
 * Placeholder school mark ("PGV" crest) until the school provides its original high-res logo.
 * Swap this component's contents for <Image src="/logo.png" …/> once the file is available.
 */
export function SchoolBadge({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Pravinkumar G. Vora School"
      className={cn("shrink-0", className)}
    >
      <path d="M32 3 57 12v18c0 15.5-10.6 26.4-25 31C17.6 56.4 7 45.5 7 30V12L32 3Z" fill="#234E9A" />
      <path d="M32 7.5 53 15v15c0 13.2-8.8 22.6-21 26.6C19.8 52.6 11 43.2 11 30V15l21-7.5Z" fill="none" stroke="#F3C744" strokeWidth="2" />
      <text x="32" y="38" textAnchor="middle" fontFamily="Poppins, sans-serif" fontWeight="700" fontSize="16" fill="#fff">
        PGV
      </text>
      <path d="M22 45h20" stroke="#F3C744" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
