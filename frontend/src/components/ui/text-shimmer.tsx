"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface TextShimmerProps {
  children: string;
  as?: React.ElementType;
  className?: string;
  duration?: number;
  spread?: number;
}

export function TextShimmer({
  children,
  as: Component = "span",
  className,
}: TextShimmerProps) {
  return (
    <Component className={cn("inline-block text-zinc-300", className)}>
      {children}
    </Component>
  );
}
