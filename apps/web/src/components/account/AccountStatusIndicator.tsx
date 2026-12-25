import type { ProviderAccountIndicator } from "~/lib/navigation";

export interface AccountStatusIndicatorProps {
  accountCount?: number;
  activeAccountCount?: number;
  indicator?: ProviderAccountIndicator;
}

export function AccountStatusIndicator(props: AccountStatusIndicatorProps) {
  const hasActiveAccounts = typeof props.activeAccountCount === "number" && props.activeAccountCount > 0;
  const indicatorClass = props.indicator === "error" ? "bg-red-500" : props.indicator === "warning" ? "bg-yellow-500" : "bg-primary";

  return (
    <>
      {hasActiveAccounts && props.indicator ? (
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className={`absolute inset-0 inline-flex h-full w-full animate-ping rounded-full opacity-75 ${indicatorClass}`} />
          <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${indicatorClass}`} />
        </span>
      ) : (
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
        </span>
      )}
    </>
  );
}
