import type { ReactNode } from "react";
import { cn } from "~/lib/utils";

export interface UiBadgeProps {
  variant?: "default" | "secondary" | "destructive" | "outline" | "ghost" | "link";
  class?: string | string[];
  className?: string | string[];
  children?: ReactNode;
}

const variantClasses = {
  default: "bg-primary text-primary-foreground",
  secondary: "bg-secondary text-secondary-foreground",
  destructive: "bg-destructive/60 text-white",
  outline: "border-border text-foreground",
  ghost: "",
  link: "text-primary underline-offset-4",
};

export function UiBadge(props: UiBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-full border border-transparent px-2 py-0.5 text-xs font-medium transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [&>svg]:size-3",
        variantClasses[props.variant ?? "default"],
        props.class,
        props.className
      )}
    >
      {props.children}
    </span>
  );
}
