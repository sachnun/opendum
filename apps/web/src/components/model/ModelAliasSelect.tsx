import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "~/api";
import { dataKeys } from "~/lib/data-keys";
import { UiIcon } from "~/components/ui/UiIcon";
import { UiPopover } from "~/components/ui/UiPopover";
import { asButtonProps } from "~/components/ui/trigger";

export interface ModelAliasSelectProps {
  modelValue: string;
  defaultId?: string;
  onValueChange: (value: string) => void;
}

const MAX_RESULTS = 200;

export function ModelAliasSelect(props: ModelAliasSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const catalogQuery = useQuery({
    queryKey: dataKeys.modelCatalog,
    queryFn: () => api.models.catalog(),
    initialData: [] as string[],
  });
  const models = catalogQuery.data ?? [];
  const filteredModels = ((() => {
    const term = search.trim().toLowerCase();
    const matched = term ? models.filter((id) => id.toLowerCase().includes(term)) : models;
    return matched.slice(0, MAX_RESULTS);
  })());

  useEffect(() => {
    setSearch("");
    if (open) queueMicrotask(() => searchInputRef.current?.focus());
  }, [open]);

  function select(value: string) {
    props.onValueChange(value);
    setOpen(false);
  }

  return (
    <UiPopover
      open={open}
      onOpenChange={setOpen}
      align="start"
      contentClass="w-[min(90vw,28rem)] p-0"
      trigger={(triggerProps) => (
        <button
          {...asButtonProps(triggerProps)}
          type="button"
          className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className={`truncate font-mono text-xs ${props.modelValue ? "" : "text-muted-foreground"}`}>
            {props.modelValue || "None"}
          </span>
          <UiIcon name="i-lucide-chevron-down" className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      )}
      content={
        <>
          <div className="border-b border-border p-2">
            <input
              ref={searchInputRef}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              placeholder="Search model..."
              className="h-8 w-full rounded-md bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="max-h-72 overflow-y-auto p-1">
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
              onClick={() => select("")}
            >
              <UiIcon name="i-lucide-check" className={`size-3.5 ${props.modelValue ? "opacity-0" : "opacity-100"}`} />
              <span className="truncate text-xs text-muted-foreground">
                None
                {(props.defaultId && (<>
                  <span> · uses {props.defaultId}</span>
                </>))}
              </span>
            </button>
            {filteredModels.map((id) => (<button key={id}
                  type="button"
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-accent"
                  onClick={() => select(id)}
                >
                  <UiIcon name="i-lucide-check" className={`size-3.5 ${props.modelValue === id ? "opacity-100" : "opacity-0"}`} />
                  <span className="truncate font-mono text-[11px]">{id}</span>
                </button>))}
            {(filteredModels.length === 0 && (<>
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                {catalogQuery.isPending ? "Loading models..." : "No model found."}
              </p>
            </>))}
          </div>
        </>
      }
    />
  );
}
