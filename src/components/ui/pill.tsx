import { cn } from "./cn";

type Tone = "success" | "danger" | "warn" | "neutral" | "primary";
const tones: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  warn: "bg-warn-soft text-[#9a7400]",
  neutral: "bg-[#eef1f6] text-muted",
  primary: "bg-soft text-primary",
};

export function Pill({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}>
      {children}
    </span>
  );
}
