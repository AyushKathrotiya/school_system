import { cn } from "./cn";

export type HouseColor = "red" | "blue" | "green" | "yellow";

export const houseBg: Record<HouseColor, string> = {
  red: "bg-house-red",
  blue: "bg-house-blue",
  green: "bg-house-green",
  yellow: "bg-house-yellow",
};
const houseSoft: Record<HouseColor, string> = {
  red: "bg-danger-soft text-house-red",
  blue: "bg-soft text-house-blue",
  green: "bg-success-soft text-house-green",
  yellow: "bg-warn-soft text-[#9a7400]",
};

export function asHouse(color: string | null | undefined): HouseColor | null {
  return color === "red" || color === "blue" || color === "green" || color === "yellow" ? color : null;
}

/** Small colour-coded house pill, e.g. "● Blue". */
export function HousePill({ color, label, className }: { color: HouseColor; label: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", houseSoft[color], className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", houseBg[color])} />
      {label}
    </span>
  );
}
