import type { ReactNode } from "react";
import { cn } from "~/lib/utils";

export interface UiCardProps {
  class?: string | string[];
  className?: string | string[];
  id?: string;
  "data-model-id"?: string;
  "data-account-id"?: string;
  children?: ReactNode;
}

export function UiCard(props: UiCardProps) {
  return (
    <div
      id={props.id}
      data-model-id={props["data-model-id"]}
      data-account-id={props["data-account-id"]}
      className={cn("flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm", props.class, props.className)}
    >
      {props.children}
    </div>
  );
}

export function UiCardHeader(props: UiCardProps) {
  return <div className={cn("grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-6", props.class, props.className)}>{props.children}</div>;
}

export function UiCardTitle(props: UiCardProps) {
  return <div className={cn("font-semibold leading-none", props.class, props.className)}>{props.children}</div>;
}

export function UiCardContent(props: UiCardProps) {
  return <div className={cn("px-6", props.class, props.className)}>{props.children}</div>;
}
