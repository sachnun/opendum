import type { ButtonHTMLAttributes, HTMLAttributes, ReactElement } from "react";

type Placement = "top" | "right" | "bottom" | "left";
type Align = "start" | "center" | "end";

export function placement(side: Placement, align: Align): `${Placement}-${"start" | "end"}` | Placement {
  return align === "center" ? side : `${side}-${align}`;
}

export type TriggerRenderer = (childProps: HTMLAttributes<HTMLElement>) => ReactElement;

export function asButtonProps(props: HTMLAttributes<HTMLElement>): ButtonHTMLAttributes<HTMLButtonElement> {
  return props as unknown as ButtonHTMLAttributes<HTMLButtonElement>;
}

export function asSpanProps(props: HTMLAttributes<HTMLElement>): HTMLAttributes<HTMLSpanElement> {
  return props as unknown as HTMLAttributes<HTMLSpanElement>;
}
