import type { ReactNode } from "react";
import { UiBadge } from "~/components/ui/UiBadge";
import { UiIcon } from "~/components/ui/UiIcon";

export interface ApiKeyAccessSectionProps {
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  children?: ReactNode;
}

export function ApiKeyAccessSection(props: ApiKeyAccessSectionProps) {
  return (
    <details open={props.defaultOpen ?? false} className="rounded-sm border border-border/60 bg-muted/20">
      <summary className="flex w-full cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-left text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{props.title}</span>
          {(props.badge && (<>
            <UiBadge variant="outline" className="text-[10px] font-normal">
              {props.badge}
            </UiBadge>
          </>))}
        </span>
        <UiIcon name="i-lucide-chevron-down" className="size-4 text-muted-foreground transition-transform" />
      </summary>
      <div className="px-3 pb-3">{props.children}</div>
    </details>
  );
}
