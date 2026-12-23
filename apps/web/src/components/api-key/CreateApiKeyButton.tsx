import { useEffect, useRef, useState } from "react";
import { api } from "~/api";
import { errorText, settle } from "~/lib/settle";
import { cn } from "~/lib/utils";
import { UiButton } from "~/components/ui/UiButton";
import { UiDialog } from "~/components/ui/UiDialog";
import { UiIcon } from "~/components/ui/UiIcon";

export interface CreateApiKeyButtonProps {
  triggerClass?: string;
  readonly?: boolean;
  onCreated: () => void;
}

export function CreateApiKeyButton(props: CreateApiKeyButtonProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [hasCreatedKey, setHasCreatedKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const createButtonLabel = ((() => (name.trim() ? "Create" : "Skip"))());

  function reset() {
    setName("");
    setCreatedKey(null);
    setHasCreatedKey(false);
    setCopied(false);
    setErrorMessage("");
  }

  function handleOpenChange(value: boolean) {
    if (!value) {
      if (hasCreatedKey) props.onCreated();
      reset();
    }
    setOpen(value);
  }

  async function createKey() {
    if (props.readonly) return;
    setIsCreating(true);
    setErrorMessage("");
    const created = await settle(() => api.apiKeys.create({ name: name.trim() || undefined }));
    setIsCreating(false);
    if (!created.ok) {
      setErrorMessage(errorText(created.error, "Failed to create API key"));
      return;
    }
    if (!created.value.success) {
      setErrorMessage(created.value.error);
      return;
    }
    setCreatedKey(created.value.data.key);
    setHasCreatedKey(true);
  }

  async function copyKey() {
    const key = createdKey;
    if (!key) return;
    await navigator.clipboard.writeText(key);
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopied(false);
      setOpen(false);
      copyTimerRef.current = null;
    }, 2000);
  }

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  return (
    <>
      <UiButton
        variant="outline"
        className={cn("gap-2", props.triggerClass)}
        disabled={props.readonly}
        onClick={() => setOpen(true)}
      >
        <UiIcon name="i-lucide-plus" className="size-4" />
        Create API Key
      </UiButton>

      <UiDialog
        open={open}
        onOpenChange={handleOpenChange}
        preventOutsideClose={isCreating}
        preventEscapeClose={isCreating}
        ui={{ content: "max-h-[calc(100dvh-1rem)] p-4 sm:max-w-md sm:p-6" }}
        content={
          (createdKey ? (<>
            <div className="space-y-1.5 pr-6">
              <h2 className="text-lg font-semibold leading-none tracking-tight">API Key Created</h2>
              <p className="sr-only">Your new API key is ready to use.</p>
            </div>
            <div className="space-y-4 py-1">
              <div className="rounded-md border border-border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Your API Key</p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 break-all rounded bg-background px-2 py-1 font-mono text-xs font-medium">
                    {createdKey}
                  </code>
                  <UiButton type="button" variant="outline" size="sm" className="h-8 shrink-0 px-2" onClick={() => void copyKey()}>
                    <UiIcon name={copied ? "i-lucide-check" : "i-lucide-copy"} className="size-3.5" />
                    {copied ? "Copied" : "Copy"}
                  </UiButton>
                </div>
              </div>
            </div>
          </>) : (
              <>
                <div className="space-y-1.5 pr-6">
                  <h2 className="text-lg font-semibold leading-none tracking-tight">Create API Key</h2>
                  <p className="sr-only">Create a new API key for accessing Opendum.</p>
                </div>

                <form
                  className="space-y-4 py-1"
                  autoComplete="off"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void createKey();
                  }}
                >
                  {(errorMessage && (<>
                    <div className="relative w-full rounded-lg border border-destructive/50 px-4 py-3 text-sm text-destructive">
                      <UiIcon name="i-lucide-alert-circle" className="absolute left-4 top-4 size-4" />
                      <div className="pl-7 text-xs">{errorMessage}</div>
                    </div>
                  </>))}

                  <div className="space-y-2">
                    <label htmlFor="api-key-name" className="text-sm font-medium">
                      Name
                    </label>
                    <input
                      id="api-key-name"
                      value={name}
                      type="text"
                      disabled={isCreating}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                      placeholder="My API Key"
                      onChange={(event) => setName(event.currentTarget.value)}
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <UiButton type="button" variant="outline" size="sm" disabled={isCreating} onClick={() => setOpen(false)}>
                      Cancel
                    </UiButton>
                    <UiButton type="submit" size="sm" disabled={isCreating}>
                      {(isCreating && (<>
                        <UiIcon name="i-lucide-loader-2" className="size-3.5 animate-spin" />
                      </>))}
                      {isCreating ? "Creating..." : createButtonLabel}
                    </UiButton>
                  </div>
                </form>
              </>
            ))
        }
      />
    </>
  );
}
