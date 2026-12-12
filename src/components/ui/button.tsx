import type { ButtonHTMLAttributes } from "react";
import Link from "next/link";
import { cn } from "./cn";

type Variant = "primary" | "gold" | "secondary" | "ghost" | "danger";
const styles: Record<Variant, string> = {
  primary: "bg-primary text-white hover:bg-primary-dark disabled:bg-primary/50",
  /** on deep-blue headers, like the website hero buttons */
  gold: "bg-gold text-primary-dark hover:brightness-95 disabled:opacity-60",
  secondary: "bg-soft text-primary hover:bg-line",
  ghost: "bg-transparent text-primary hover:bg-soft",
  danger: "bg-danger text-white hover:brightness-95",
};
const base =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-btn)] px-5 text-[15px] font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed";

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={cn(base, styles[variant], className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = "primary",
  className,
  children,
}: {
  href: string;
  variant?: Variant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={cn(base, styles[variant], className)}>
      {children}
    </Link>
  );
}
