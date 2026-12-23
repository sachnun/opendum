import { Tooltip } from "@ark-ui/react/tooltip";
import { Portal } from "@ark-ui/react/portal";
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { placement, type TriggerRenderer } from "~/components/ui/trigger";

type TooltipSide = "top" | "right" | "bottom" | "left";
type TooltipAlign = "start" | "center" | "end";

export interface UiTooltipProps {
  text?: string;
  side?: TooltipSide;
  align?: TooltipAlign;
  sideOffset?: number;
  alignOffset?: number;
  delayDuration?: number;
  disabled?: boolean;
  arrow?: boolean;
  class?: string | string[];
  className?: string | string[];
  contentClass?: string | string[];
  trigger?: TriggerRenderer;
  content?: ReactNode;
  children?: ReactNode;
}

export function UiTooltip(props: UiTooltipProps) {
  const body = props.content ?? props.text;

  if (props.disabled) {
    return <>{props.trigger ? props.trigger({}) : props.children}</>;
  }

  return (
    <Tooltip.Root
      openDelay={props.delayDuration}
      closeDelay={0}
      positioning={{
        placement: placement(props.side ?? "top", props.align ?? "center"),
        offset: { mainAxis: props.sideOffset ?? 6, crossAxis: props.alignOffset ?? 0 },
      }}
      lazyMount
      unmountOnExit
    >
      {props.trigger ? (
        <Tooltip.Trigger asChild>{props.trigger({})}</Tooltip.Trigger>
      ) : props.children ? (
        <Tooltip.Trigger asChild>{props.children}</Tooltip.Trigger>
      ) : null}
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content
            className={cn(
              "z-50 max-w-72 rounded-md border border-border bg-background px-2 py-1.5 text-xs leading-snug text-foreground shadow-lg outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1 [@media(hover:none)]:hidden [@media(pointer:coarse)]:hidden",
              props.contentClass,
              props.class,
              props.className
            )}
          >
            {body}
            {(props.arrow ?? true) && (
              <Tooltip.Arrow className="fill-background">
                <Tooltip.ArrowTip />
              </Tooltip.Arrow>
            )}
          </Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  );
}
