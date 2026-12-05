import React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?:
    | "default"
    | "success"
    | "emerald"
    | "warning"
    | "danger"
    | "purple"
    | "violet"
    | "cyan"
    | "outline";
  dot?: boolean;
}

export function Badge({
  className,
  variant = "default",
  dot = false,
  children,
  ...props
}: BadgeProps) {
  const variantStyles = {
    default: "bg-zinc-800/80 text-zinc-300 border-zinc-700/80",
    success: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    emerald: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    warning: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    danger: "bg-red-500/10 text-red-400 border-red-500/20",
    purple: "bg-zinc-800/80 text-zinc-200 border-zinc-700",
    violet: "bg-zinc-800/80 text-zinc-200 border-zinc-700",
    cyan: "bg-amber-500/10 text-amber-300 border-amber-500/20",
    outline: "bg-transparent text-zinc-300 border-zinc-700",
  };

  const dotColors = {
    default: "bg-zinc-400",
    success: "bg-emerald-400",
    emerald: "bg-emerald-400",
    warning: "bg-amber-400",
    danger: "bg-red-400",
    purple: "bg-zinc-400",
    violet: "bg-zinc-400",
    cyan: "bg-amber-400",
    outline: "bg-zinc-400",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-mono font-medium border transition-colors duration-150 select-none",
        variantStyles[variant],
        className
      )}
      {...props}
    >
      {dot && <span className={cn("inline-block rounded-full h-1.5 w-1.5", dotColors[variant])} />}
      <span>{children}</span>
    </div>
  );
}
