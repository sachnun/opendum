import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { compareText } from "@opendum/models/compare";
import { SORT_ORDER, anchorId } from "@opendum/models/ranking";
import { compareEntries } from "@opendum/models/sort";
import { dayKeys, emptyStats, hourKeys, LOOKBACK_HOURS, MODEL_STATS_DAYS, type ModelStats } from "@opendum/models/stats";
import { labelOf } from "@opendum/providers/provider-accounts";
import type { UsageData } from "@opendum/providers/contract";
import type { ModelListItem } from "~/lib/api-types";
import { api } from "~/api";
import { useIsAuditMode } from "~/lib/audit";
import { dataKeys } from "~/lib/data-keys";
import { invalidation } from "~/lib/invalidate";
import { queryClient } from "~/lib/query-client";
import { useLiveEvent } from "~/lib/live-event";
import { Routes } from "~/lib/routes";
import { decodeHash, settle } from "~/lib/settle";
import { costEntries, costPoints, type ModelCost } from "~/lib/model-cost";
import { DataNotice } from "~/components/common/DataNotice";
import { ModelFeatureBadges } from "~/components/model/ModelFeatureBadges";
import { ModelStatsPanel } from "~/components/model/ModelStatsPanel";
import { UiBadge } from "~/components/ui/UiBadge";
import { UiCard, UiCardContent, UiCardHeader } from "~/components/ui/UiCard";
import { UiIcon } from "~/components/ui/UiIcon";
import { UiMarquee } from "~/components/ui/UiMarquee";
import { UiSwitch } from "~/components/ui/UiSwitch";
import { UiTooltip } from "~/components/ui/UiTooltip";
import { asSpanProps } from "~/components/ui/trigger";

const STATS_BATCH_SIZE = 24;
const STATS_ROOT_MARGIN = "600px 0px";
const HIGHLIGHT_DURATION_MS = 2500;

export function ModelsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const auditMode = useIsAuditMode();

  const modelsQuery = useQuery({
    queryKey: dataKeys.models,
    queryFn: () => api.models.list({ includeStats: false }),
  });
  const models = modelsQuery.data ?? [];

  const [statsById, setStatsById] = useState<Record<string, ModelStats>>({});
  const [pendingModelId, setPendingModelId] = useState<string | null>(null);
  const [copiedModelId, setCopiedModelId] = useState<string | null>(null);
  const [visibleModelIds, setVisibleModelIds] = useState(new Set<string>());
  const [highlightedModelId, setHighlightedModelId] = useState<string | null>(null);
  const modelsRootRef = useRef<HTMLDivElement | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statsObserverRef = useRef<IntersectionObserver | null>(null);
  const queuedStatsIds = useRef(new Set<string>()).current;
  const forceStatsIds = useRef(new Set<string>()).current;
  const loadingStatsIds = useRef(new Set<string>()).current;
  const intersectingModelIds = useRef(new Set<string>()).current;
  const statsByIdRef = useRef<Record<string, ModelStats>>({});
  const copiedModelIdRef = useRef<string | null>(null);

  const emptyModelStats = emptyStats(dayKeys(MODEL_STATS_DAYS), hourKeys(LOOKBACK_HOURS));
  statsByIdRef.current = statsById;
  copiedModelIdRef.current = copiedModelId;

  function isLinked(model: ModelListItem) {
    return model.available !== false;
  }

  function isActive(model: ModelListItem) {
    return isLinked(model) && model.isEnabled;
  }

  const customModelIds = ((() => new Set(models.filter((model) => model.custom).map((model) => model.id)))());
  const enabledModelCount = () =>
    models.filter((model) => model.available !== false && model.isEnabled).length;

  const modelSections = ((() => {
    const groupedModels = new Map<string, ModelListItem[]>();

    for (const model of models) {
      const family = model.family && model.family.trim().length > 0 ? model.family : "Others";
      const familyModels = groupedModels.get(family) ?? [];
      familyModels.push(model);
      groupedModels.set(family, familyModels);
    }

    for (const familyModels of groupedModels.values()) familyModels.sort(compareEntries);

    const rankedFamilies = SORT_ORDER.filter((family) => family !== "Others");
    const rankedSet = new Set<string>(rankedFamilies);

    const sections = rankedFamilies
      .map((family) => ({ name: family, anchorId: anchorId(family), models: groupedModels.get(family) ?? [] }))
      .filter((section) => section.models.length > 0);

    const tailSections = [...groupedModels.keys()]
      .filter((family) => family !== "Others" && !rankedSet.has(family))
      .sort((a, b) => compareText(a, b))
      .map((family) => ({ name: family, anchorId: anchorId(family), models: groupedModels.get(family) ?? [] }));

    const otherModels = groupedModels.get("Others") ?? [];
    if (otherModels.length > 0) {
      tailSections.push({ name: "Others", anchorId: "other-models-misc", models: otherModels });
    }

    if (tailSections.length > 0) {
      const firstTail = tailSections[0];
      if (firstTail) sections.push({ ...firstTail, anchorId: "other-models" });
      sections.push(...tailSections.slice(1));
    }

    return sections;
  })());

  function observeCards() {
    if (!statsObserverRef.current) return;
    const root = modelsRootRef.current;
    if (!root) return;

    statsObserverRef.current.disconnect();
    intersectingModelIds.clear();

    for (const element of root.querySelectorAll<HTMLElement>("[data-model-id]")) {
      statsObserverRef.current.observe(element);
    }
  }

  function queueStats(modelIds: Iterable<string>, options: { force?: boolean } = {}) {
    for (const modelId of modelIds) {
      if (!options.force && statsByIdRef.current[modelId]) continue;
      if (loadingStatsIds.has(modelId)) continue;
      queuedStatsIds.add(modelId);
      if (options.force) forceStatsIds.add(modelId);
    }

    if (queuedStatsIds.size === 0 || statsTimerRef.current) return;
    statsTimerRef.current = setTimeout(() => {
      statsTimerRef.current = null;
      void flushStats();
    }, 80);
  }

  async function flushStats() {
    const modelIds = Array.from(queuedStatsIds).slice(0, STATS_BATCH_SIZE);
    for (const modelId of modelIds) queuedStatsIds.delete(modelId);
    const force = modelIds.some((modelId) => forceStatsIds.has(modelId));
    for (const modelId of modelIds) forceStatsIds.delete(modelId);

    await loadStats(modelIds, { force });

    if (queuedStatsIds.size > 0) {
      statsTimerRef.current = setTimeout(() => {
        statsTimerRef.current = null;
        void flushStats();
      }, 80);
    }
  }

  async function loadStats(modelIds: string[], options: { force?: boolean } = {}) {
    const availableModelIds = new Set(models.filter((model) => model.available !== false).map((model) => model.id));
    const requestedModelIds = Array.from(new Set(modelIds))
      .filter((modelId) => availableModelIds.has(modelId) && !customModelIds.has(modelId))
      .filter((modelId) => !loadingStatsIds.has(modelId))
      .filter((modelId) => options.force || !statsByIdRef.current[modelId]);

    if (requestedModelIds.length === 0) return;

    for (const modelId of requestedModelIds) loadingStatsIds.add(modelId);

    const loaded = await settle(() => api.models.stats({ models: requestedModelIds }));
    if (loaded.ok) {
      setStatsById((current) => ({ ...current, ...loaded.value }));
    }
    for (const modelId of requestedModelIds) loadingStatsIds.delete(modelId);
  }

  function applyUsage(data: UsageData) {
    setStatsById((current) => ({ ...current, ...data.modelStats }));
  }

  useLiveEvent("usage", applyUsage);

  function pruneStats() {
    const availableModelIds = new Set(models.filter((model) => model.available !== false).map((model) => model.id));

    setStatsById((current) =>
      Object.fromEntries(Object.entries(current).filter(([modelId]) => availableModelIds.has(modelId)))
    );
    for (const modelId of forceStatsIds) {
      if (!availableModelIds.has(modelId)) forceStatsIds.delete(modelId);
    }
    setVisibleModelIds((current) => new Set([...current].filter((modelId) => availableModelIds.has(modelId))));
    for (const modelId of intersectingModelIds) {
      if (!availableModelIds.has(modelId)) intersectingModelIds.delete(modelId);
    }
  }

  const modelsKey = models.map((model) => `${model.id}:${model.available !== false}`).join("\n");
  const modelSectionsKey = modelSections.map((section) => section.anchorId).join("\n");

  useEffect(() => {
    pruneStats();
    queueMicrotask(observeCards);
  }, [modelsKey]);

  useEffect(() => {
    queueMicrotask(observeCards);
  }, [modelSectionsKey]);


  async function copyId(modelId: string) {
    await navigator.clipboard.writeText(modelId);
    setCopiedModelId(modelId);
    window.setTimeout(() => {
      if (copiedModelIdRef.current === modelId) setCopiedModelId(null);
    }, 2000);
  }

  function applyEnabled(modelId: string, enabled: boolean) {
    const current = modelsQuery.data;
    if (!current) return;
    queryClient.setQueryData<ModelListItem[]>(dataKeys.models, current.map((model) => (model.id === modelId ? { ...model, isEnabled: enabled } : model)));
  }

  function costSummary(cost: ModelCost) {
    return `${costPoints(cost.input ?? 0)}/${costPoints(cost.output ?? 0)}`;
  }

  async function enableModel(model: ModelListItem, enabled: boolean) {
    if (auditMode || model.available === false) return;
    setPendingModelId(model.id);
    const previousValue = model.isEnabled;
    applyEnabled(model.id, enabled);

    const updated = await settle(() => api.models.setEnabled({ modelId: model.id, enabled }));
    setPendingModelId(null);
    if (updated.ok && updated.value.success) {
      invalidation.patchModelEnabled(updated.value.data.model, updated.value.data.enabled);
      void invalidation.invalidateModelAvailability();
    } else {
      applyEnabled(model.id, previousValue);
    }
  }

  function hashModel(hash: string): string | null {
    const raw = hash.startsWith("#") ? hash.slice(1) : hash;
    const id = raw.startsWith("model-") ? raw.slice("model-".length) : raw;
    if (!id) return null;
    return decodeHash(id);
  }

  useEffect(() => {
    const raw = location.hash;
    const hashRaw = raw.startsWith("#") ? raw.slice(1) : raw;
    if (!hashRaw.startsWith("model-")) return;
    const id = hashModel(raw);
    if (!id) return;
    if (highlightedModelId === id) return;

    setHighlightedModelId(id);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedModelId(null);
      highlightTimerRef.current = null;
    }, HIGHLIGHT_DURATION_MS);

    if (location.pathname === Routes.models) {
      window.history.replaceState(window.history.state, "", Routes.models);
    }
  }, [location.hash]);

  useEffect(() => {
    statsObserverRef.current = new IntersectionObserver(
      (entries) => {
        const visibleIds: string[] = [];

        for (const entry of entries) {
          const modelId = (entry.target as HTMLElement).dataset.modelId;
          if (!modelId) continue;

          if (!entry.isIntersecting) {
            intersectingModelIds.delete(modelId);
            continue;
          }

          setVisibleModelIds((current) => new Set(current).add(modelId));
          intersectingModelIds.add(modelId);
          visibleIds.push(modelId);
        }

        if (visibleIds.length > 0) queueStats(visibleIds);
      },
      { rootMargin: STATS_ROOT_MARGIN }
    );

    observeCards();

  return () => {
    statsObserverRef.current?.disconnect();
    statsObserverRef.current = null;
    if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
  };
  }, []);

  function openPlayground(modelId: string) {
    void navigate({ to: Routes.playground as never, search: { model: modelId, compare: "auto" } as never });
  }

  return (
    <div ref={modelsRootRef} className="space-y-6">
      <div className="web-header-divider">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold">Models</h2>
          <UiBadge variant="outline">
            {enabledModelCount()}/{models.length}
          </UiBadge>
        </div>
      </div>

      <DataNotice error={modelsQuery.error ?? undefined} />
      {(models.length > 0 && (<>
        <div className="space-y-6">
          {modelSections.map((section) => (<section key={section.anchorId} id={section.anchorId} className="scroll-mt-24 space-y-4 md:space-y-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold">{section.name}</h3>
                  <UiBadge variant="outline" className="text-[10px] font-normal">
                    {section.models.length} models
                  </UiBadge>
                </div>
                <div className="web-card-grid">
                  {section.models.map((model) => (<UiCard key={model.id}
                        id={`model-${model.id}`}
                        data-model-id={model.id}
                        className={`flex h-full flex-col scroll-mt-20 bg-transparent [contain-intrinsic-size:auto_12rem] [content-visibility:auto] transition-[border-color,box-shadow] duration-[1800ms] ease-out${
                          isLinked(model) ? (isActive(model) ? "" : " opacity-65") : " grayscale opacity-40"
                        }${
                          highlightedModelId === model.id
                            ? " border-primary shadow-[0_0_0_3px_var(--primary)]"
                            : " border-border shadow-none"
                        }`}
                      >
                        <UiCardHeader className="pb-1">
                          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                            <button
                              type="button"
                              className={`-m-1 flex min-w-0 flex-1 items-center gap-1.5 rounded-md p-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                                isLinked(model) ? "cursor-pointer" : "cursor-default"
                              }`}
                              disabled={!isLinked(model)}
                              aria-label={`Copy model ID ${model.id}`}
                              onClick={() => void copyId(model.id)}
                            >
                              <span className="flex size-3 shrink-0 items-center justify-center">
                                <UiIcon
                                  name={copiedModelId === model.id ? "i-lucide-check" : "i-lucide-copy"}
                                  className="size-3"
                                />
                              </span>
                              <UiMarquee text={model.id} className="flex-1 font-mono text-sm font-semibold leading-5" />
                            </button>
                            <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
                              {(isLinked(model) ? (<>
                                <UiTooltip text="Playground">
                                  <button
                                    type="button"
                                    className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
                                    aria-label="Try in Playground"
                                    onClick={() => openPlayground(model.id)}
                                  >
                                    <UiIcon name="i-lucide-flask-conical" className="size-3" />
                                  </button>
                                </UiTooltip>
                              </>) : (<button
                                    type="button"
                                    className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
                                    aria-label="Try in Playground"
                                    onClick={() => openPlayground(model.id)}
                                  >
                                    <UiIcon name="i-lucide-flask-conical" className="size-3" />
                                  </button>))}
                              <span className="w-5 text-right text-[11px] leading-none text-muted-foreground">
                                {isActive(model) ? "On" : "Off"}
                              </span>
                              <UiSwitch
                                checked={isActive(model)}
                                disabled={!isLinked(model) || pendingModelId === model.id || auditMode}
                                title={isLinked(model) ? (model.isEnabled ? "Disable" : "Enable") : undefined}
                                onCheckedChange={(checked) => void enableModel(model, checked)}
                              />
                            </div>
                          </div>

                          <div className="mt-1 flex items-start justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              {model.providers.map((provider) => (<UiBadge key={provider}
                                    variant="outline"
                                    className={
                                      isLinked(model)
                                        ? "text-[10px] font-normal"
                                        : "text-[10px] font-normal border-border/60 text-muted-foreground opacity-70"
                                    }
                                  >
                                    {labelOf(provider)}
                                  </UiBadge>))}
                            </div>
                            {(model.cost ? (<UiTooltip
                                  side="left"
                                  trigger={(triggerProps) => (
                                    <span
                                      {...asSpanProps(triggerProps)}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] font-normal leading-none text-muted-foreground tabular-nums"
                                    >
                                      <UiIcon name="i-lucide-coins" className="size-3" />
                                      {costSummary(model.cost as ModelCost)}
                                    </span>
                                  )}
                                  content={
                                    <div className="space-y-0.5">
                                      <p className="font-medium">Cost in points per 1M tokens</p>
                                      {(costEntries(model.cost as ModelCost)).map((entry) => (<p>
                                            {entry.label}: {costPoints(entry.value)}
                                          </p>))}
                                    </div>
                                  }
                                />) : null)}
                          </div>
                        </UiCardHeader>

                        <UiCardContent className="flex flex-1 flex-col pt-0">
                          <div className="mt-auto space-y-3">
                            <ModelFeatureBadges model={model} />
                            {(visibleModelIds.has(model.id) ? (<>
                              <ModelStatsPanel
                                stats={model.stats ?? emptyModelStats}
                                statsMap={statsById}
                                modelId={model.id}
                                label={model.id}
                                disabled={!isActive(model)}
                                compact
                                animateDeltas={false}
                              />
                            </>) : (<div className="min-h-[7.75rem]" aria-hidden="true" />))}
                          </div>
                        </UiCardContent>
                      </UiCard>))}
                </div>
              </section>))}
        </div>
      </>))}
    </div>
  );
}

export default ModelsPage;
