import { UiIcon } from "~/components/ui/UiIcon";

function messageOf(error: unknown): string {
  if (!error) return "";
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (typeof error === "object" && "message" in error && typeof (error as { message: unknown }).message === "string") {
    return (error as { message: string }).message;
  }

  return "The web app could not load live data.";
}

export function DataNotice(props: { error?: unknown }) {
  if (!props.error) return null;

  return (
    <div className="relative w-full rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground" role="alert">
      <div className="flex gap-3">
        <UiIcon name="i-lucide-triangle-alert" className="mt-0.5 size-4 shrink-0 text-yellow-500" />
        <div>
          <p className="font-medium text-foreground">Unable to load live data</p>
          <p className="mt-1 text-muted-foreground">{messageOf(props.error)}</p>
        </div>
      </div>
    </div>
  );
}
