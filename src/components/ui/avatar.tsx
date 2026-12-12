import { cn } from "./cn";
import { houseBg, type HouseColor } from "./house";

export function initials(name: string) {
  const parts = name.replace(/^(Mr|Mrs|Ms|Dr)\.?\s+/i, "").trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Octagon avatar with initials (the emblem's shape, as on the website); coloured by house when given. */
export function Avatar({
  name,
  house,
  size = 40,
  className,
}: {
  name: string;
  house?: HouseColor | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      className={cn(
        "octagon inline-flex shrink-0 items-center justify-center font-semibold text-white",
        house ? houseBg[house] : "bg-primary",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
