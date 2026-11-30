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
    default: "bg-slate-800/80 text-slate-300 border-white/10",
    success: "bg-emerald-950/60 text-emerald-300 border-emerald-500/30",
    emerald: "bg-emerald-950/60 text-emerald-300 border-emerald-500/30",
    warning: "bg-amber-950/60 text-amber-300 border-amber-500/30",
    danger: "bg-rose-950/60 text-rose-300 border-rose-500/30",
    purple: "bg-violet-950/60 text-violet-300 border-violet-500/30",
    violet: "bg-violet-950/60 text-violet-300 border-violet-500/30",
    cyan: "bg-cyan-950/60 text-cyan-300 border-cyan-500/30",
    outline: "bg-white/[0.03] text-slate-300 border-white/15",
  };

  const dotColors = {
    default: "bg-slate-400",
    success: "bg-emerald-400",
    emerald: "bg-emerald-400",
    warning: "bg-amber-400",
    danger: "bg-rose-400",
    purple: "bg-violet-400",
    violet: "bg-violet-400",
    cyan: "bg-cyan-400",
    outline: "bg-slate-400",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-mono font-medium border transition-colors duration-150 select-none",
        variantStyles[variant],
        className
      )}
      {...props}
    >
      {dot && (
        <span className="relative flex h-1.5 w-1.5">
          <span className={cn("relative inline-flex rounded-full h-1.5 w-1.5", dotColors[variant])} />
          <span className={cn("relative inline-flex rounded-full h-1.5 w-1.5", dotColors[variant])} />
        </span>
      )}
      <span>{children}</span>
    </div>
  );
}
