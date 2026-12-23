import { useEffect, useRef, useState, type FocusEvent as ReactFocusEvent } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { labelOf } from "@opendum/providers/provider-accounts";
import type { ModelSearchItem } from "~/lib/api-types";
import { api } from "~/api";
import { dataKeys } from "~/lib/data-keys";
import { Routes } from "~/lib/routes";
import { UiBadge } from "~/components/ui/UiBadge";
import { UiIcon } from "~/components/ui/UiIcon";
import { UiTooltip } from "~/components/ui/UiTooltip";

const MAX_SUGGESTIONS = 50;
const SUGGESTION_LIST_ID = "model-search-suggestions";

export function ModelSearchPopover(props: { onFocusChange?: (focused: boolean) => void }) {
  const location = useLocation();
  const navigate = useNavigate();

  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [search, setSearch] = useState("");
  const [placeholderModelIndex, setPlaceholderModelIndex] = useState(0);
  const [modelsRequested, setModelsRequested] = useState(false);
  const placeholderTimerRef = useRef<number | null>(null);

  const searchQuery = useQuery({
    queryKey: dataKeys.modelSearch,
    queryFn: () => api.models.search(),
    initialData: [] as ModelSearchItem[],
    enabled: modelsRequested,
  });

  const models = searchQuery.data ?? [];
  const placeholderModels = ((() =>
    models
      .filter((model) => model.isEnabled !== false)
      .map((model) => model.id)
      .slice(0, 24)
  )());
  const activePlaceholderModel = ((() => placeholderModels[placeholderModelIndex] ?? null)());
  const showAnimatedPlaceholder = ((() => search.length === 0 && activePlaceholderModel !== null)());
  const matchedModels = ((() => {
    const term = search.trim().toLowerCase();
    if (!term) return models;

    return models.filter((model) => {
      const providers = model.providers.map(labelOf).join(" ");
      return `${model.id} ${providers}`.toLowerCase().includes(term);
    });
  })());
  const filteredModels = ((() => matchedModels.slice(0, MAX_SUGGESTIONS))());
  const hasMoreMatches = ((() => matchedModels.length > filteredModels.length)());
  const activeSuggestionModel = ((() => filteredModels[activeSuggestionIndex] ?? null)());

  const filteredModelsKey = filteredModels.map((model) => model.id).join("\n");
  const placeholderModelsKey = placeholderModels.join("\n");
  const placeholderModelsRef = useRef(placeholderModels);
  placeholderModelsRef.current = placeholderModels;
  const locationKey = `${location.pathname}${location.searchStr}${location.hash}`;

  useEffect(() => {
    if (filteredModels.length === 0) {
      setActiveSuggestionIndex(-1);
      return;
    }

    if (activeSuggestionIndex < 0 || activeSuggestionIndex >= filteredModels.length) {
      setActiveSuggestionIndex(0);
    }
  }, [filteredModelsKey]);

  useEffect(() => {
    if (placeholderModelIndex >= placeholderModels.length) setPlaceholderModelIndex(0);
  }, [placeholderModelsKey]);

  useEffect(() => {
    setSuggestionsOpen(false);
    setActiveSuggestionIndex(-1);
    setSearch("");
  }, [locationKey]);

  useEffect(() => {
    placeholderTimerRef.current = window.setInterval(() => {
      const total = placeholderModelsRef.current.length;
      if (total <= 1) return;
      setPlaceholderModelIndex((current) => (current + 1) % total);
    }, 2600);
    return () => {
      if (placeholderTimerRef.current) window.clearInterval(placeholderTimerRef.current);
    };
  }, []);

  function ensureLoaded() {
    if (modelsRequested || models.length > 0) return;
    setModelsRequested(true);
  }

  function openSuggestions() {
    ensureLoaded();
    props.onFocusChange?.(true);
    setSuggestionsOpen(true);
    if (filteredModels.length > 0 && activeSuggestionIndex === -1) {
      setActiveSuggestionIndex(0);
    }
  }

  function closeSuggestions() {
    setSuggestionsOpen(false);
    setActiveSuggestionIndex(-1);
  }

  function focusOut(event: ReactFocusEvent<HTMLDivElement>) {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && rootRef.current?.contains(nextTarget)) return;
    props.onFocusChange?.(false);
    closeSuggestions();
  }

  function moveSuggestion(delta: number) {
    openSuggestions();
    const total = filteredModels.length;
    if (total === 0) return;

    const currentIndex = activeSuggestionIndex === -1 ? 0 : activeSuggestionIndex;
    setActiveSuggestionIndex((currentIndex + delta + total) % total);
  }

  function selectSuggestion() {
    if (!suggestionsOpen) return;
    const model = activeSuggestionModel ?? filteredModels[0];
    if (model) void selectModel(model);
  }

  function clearSearch() {
    setSearch("");
    openSuggestions();
  }

  async function selectModel(model: ModelSearchItem) {
    searchInputRef.current?.blur();
    closeSuggestions();
    void navigate({ to: Routes.models as never, hash: `model-${encodeURIComponent(model.id)}` });
  }

  return (
    <div ref={rootRef} className="relative w-full max-w-xl" onBlur={focusOut}>
      <label htmlFor="model-search-input" className="sr-only">
        Search models
      </label>
      <div className="relative">
        <UiIcon name="i-lucide-search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          id="model-search-input"
          ref={searchInputRef}
          value={search}
          type="text"
          role="combobox"
          aria-expanded={suggestionsOpen}
          aria-controls={SUGGESTION_LIST_ID}
          aria-activedescendant={activeSuggestionModel ? `model-search-option-${activeSuggestionIndex}` : undefined}
          aria-autocomplete="list"
          className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-9 text-xs font-normal shadow-xs outline-none transition-all placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-sm"
          placeholder={showAnimatedPlaceholder ? "" : "Search models..."}
          autoComplete="off"
          onFocus={openSuggestions}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            openSuggestions();
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              moveSuggestion(1);
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              moveSuggestion(-1);
            }
            if (event.key === "Enter") {
              event.preventDefault();
              selectSuggestion();
            }
            if (event.key === "Escape") {
              event.stopPropagation();
              closeSuggestions();
            }
          }}
        />
        {(showAnimatedPlaceholder && (<>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-9 right-9 top-1/2 -translate-y-1/2 truncate text-xs text-muted-foreground sm:text-sm"
          >
            {activePlaceholderModel}
          </span>
        </>))}
        {(search && (<>
          <UiTooltip text="Clear">
            <button
              type="button"
              className="absolute right-2 top-1/2 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Clear model search"
              onMouseDown={(event) => event.preventDefault()}
              onClick={clearSearch}
            >
              <UiIcon name="i-lucide-x" className="size-3.5" />
            </button>
          </UiTooltip>
        </>))}
      </div>

      {(suggestionsOpen && (<>
        <div
          id={SUGGESTION_LIST_ID}
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1 max-h-[min(22rem,calc(100vh-5rem))] overflow-y-auto rounded-lg border border-border bg-background p-1 text-foreground shadow-lg"
        >
          {(filteredModels.length > 0 ? (<>
            <div className="space-y-1">
              <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Models</p>
              {filteredModels.map((model, index) => (<button key={model.id}
                    id={`model-search-option-${index}`}
                    type="button"
                    role="option"
                    aria-selected={activeSuggestionIndex === index}
                    className={`flex w-full cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none transition-colors [contain-intrinsic-size:auto_3.25rem] [content-visibility:auto] ${
                      activeSuggestionIndex === index
                        ? "bg-accent text-accent-foreground"
                        : "hover:bg-accent hover:text-accent-foreground"
                    }`}
                    onMouseEnter={() => setActiveSuggestionIndex(index)}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      void selectModel(model);
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-xs sm:text-sm">{model.id}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {model.providers.map((provider) => (<UiBadge key={provider} variant="outline" className="text-[10px] font-normal">
                              {labelOf(provider)}
                            </UiBadge>))}
                      </div>
                    </div>
                  </button>))}
              {(hasMoreMatches && (<>
                <p className="px-2 py-1.5 text-xs text-muted-foreground">Refine your search to see more.</p>
              </>))}
            </div>
          </>) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {searchQuery.isPending ? "Loading models..." : "No model found."}
              </p>
            ))}
        </div>
      </>))}
    </div>
  );
}
