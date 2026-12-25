import { useEffect } from "react";
import { useLocation } from "@tanstack/react-router";
import { labelOf } from "@opendum/providers/provider-accounts";
import { DataNotice } from "~/components/common/DataNotice";
import { UiBadge } from "~/components/ui/UiBadge";
import { UiButton } from "~/components/ui/UiButton";
import { UiCard, UiCardContent, UiCardHeader } from "~/components/ui/UiCard";
import { UiDialog } from "~/components/ui/UiDialog";
import { UiIcon } from "~/components/ui/UiIcon";
import { UiPopover } from "~/components/ui/UiPopover";
import { UiSheet } from "~/components/ui/UiSheet";
import { UiSwitch } from "~/components/ui/UiSwitch";
import { UiTooltip } from "~/components/ui/UiTooltip";
import { usePlayground, type PlaygroundQuery } from "~/lib/playground";
import { asButtonProps } from "~/components/ui/trigger";

export function PlaygroundPage(props: { search: PlaygroundQuery }) {
  const location = useLocation();

  const query = props.search;
  const playground = usePlayground(query);

  useEffect(() => {
    playground.initializeFromRoute();
  });

  useEffect(() => {
    playground.syncRoute(query);
  }, [location.searchStr]);

  useEffect(() => {
    playground.pruneUnavailablePanels();
  });

  useEffect(() => {
    playground.syncLiveTimer();
  });

  useEffect(() => {
    const options = playground.options;
    if (options && !options.hasAnyProviderAccount) {
      window.location.assign("/");
    }
  }, [playground.options]);

  return (
    <div>
      <UiDialog
        open={playground.loopDialogOpen}
        onOpenChange={playground.setLoopDialogOpen}
        ui={{ content: "sm:max-w-[400px]" }}
        content={
          <>
            <div className="space-y-1.5 pr-6">
              <h2 className="text-lg font-semibold">Run Loop</h2>
              <p className="text-sm text-muted-foreground">Choose how many times to run the selected playground scenario.</p>
            </div>
            <label className="grid gap-2 text-sm font-medium">
              Loop count
              <input
                value={playground.loopCountInput}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onChange={(event) => playground.setLoopCountInput(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    playground.runLoop();
                  }
                }}
              />
            </label>
            <div className="flex justify-end gap-2">
              <UiButton variant="outline" size="sm" onClick={() => playground.setLoopDialogOpen(false)}>
                Cancel
              </UiButton>
              <UiButton size="sm" disabled={!playground.loopCountValid} onClick={playground.runLoop}>
                Run loop
              </UiButton>
            </div>
          </>
        }
      />

      <UiSheet
        open={playground.settingsOpen}
        onOpenChange={playground.setSettingsOpen}
        side="right"
        ui={{ content: "w-[88vw] max-w-sm overflow-y-auto p-0" }}
        content={
          <div className="flex min-h-full flex-col">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-lg font-semibold">Settings</h2>
            </div>
            <div className="flex-1 space-y-6 px-5 py-5">
              <section className="space-y-4">
                <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Endpoint</h3>
                <div className="space-y-2">
                  <p className="text-sm font-medium">API Endpoint</p>
                  {(playground.ENDPOINT_OPTIONS).map((option) => (<button
                        type="button"
                        className={`flex h-auto w-full cursor-pointer flex-col items-start justify-start rounded-md border px-3 py-2 text-left text-sm disabled:cursor-default disabled:pointer-events-none disabled:opacity-50 ${
                          playground.settings.endpoint === option.value
                            ? "border-primary/35 bg-primary/10 text-primary"
                            : "border-border/70 bg-card/30 text-muted-foreground"
                        }`}
                        disabled={playground.isAnyLoading}
                        onClick={() => playground.setSettings((prev) => ({ ...prev, "endpoint": option.value }))}
                      >
                        <span className="text-xs font-medium">{option.label}</span>
                        <span
                          className={
                            playground.settings.endpoint === option.value
                              ? "text-[11px] text-primary/80"
                              : "text-[11px] text-muted-foreground"
                          }
                        >
                          {option.description}
                        </span>
                      </button>))}
                  <p className="text-xs text-muted-foreground">Pick the API style you want to test in Playground.</p>
                </div>
              </section>

              <div className="h-px bg-border" />

              <section className="space-y-4">
                <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Generation</h3>
                <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Stream Responses</p>
                    <p className="text-xs text-muted-foreground">Show tokens in real-time as they arrive</p>
                  </div>
                  <UiSwitch
                    checked={playground.settings.streamResponses}
                    disabled={playground.isAnyLoading}
                    onCheckedChange={(checked) => playground.setSettings((prev) => ({ ...prev, "streamResponses": checked }))}
                  />
                </div>
                <label className="grid gap-2 text-sm font-medium">
                  <span className="flex items-center justify-between">
                    <span>Temperature</span>
                    <span className="w-12 text-right text-sm text-muted-foreground">
                      {playground.settings.temperature.toFixed(1)}
                    </span>
                  </span>
                  <input
                    value={playground.settings.temperature}
                    type="range"
                    min="0"
                    max="2"
                    step="0.1"
                    disabled={playground.isAnyLoading}
                    className="w-full accent-primary"
                    onChange={(event) => playground.setSettings((prev) => ({ ...prev, "temperature": Number(event.currentTarget.value) }))}
                  />
                  <span className="text-xs font-normal text-muted-foreground">
                    Higher values make output more creative and random
                  </span>
                </label>
                <label className="grid gap-2 text-sm font-medium">
                  <span className="flex items-center justify-between">
                    <span>Top P</span>
                    <span className="w-12 text-right text-sm text-muted-foreground">{playground.settings.topP.toFixed(2)}</span>
                  </span>
                  <input
                    value={playground.settings.topP}
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    disabled={playground.isAnyLoading || playground.topPDeprecated}
                    className="w-full accent-primary"
                    onChange={(event) => playground.setSettings((prev) => ({ ...prev, "topP": Number(event.currentTarget.value) }))}
                  />
                  {(playground.topPDeprecated ? (<>
                    <span className="text-xs font-normal text-amber-600 dark:text-amber-400">
                      This model's provider no longer accepts top_p; using default value (1.0)
                    </span>
                  </>) : (<span className="text-xs font-normal text-muted-foreground">
                        Nucleus sampling threshold (1.0 = consider all tokens)
                      </span>))}
                </label>
                <label className="grid gap-2 text-sm font-medium">
                  Max Tokens
                  <input
                    value={playground.settings.maxTokens}
                    type="number"
                    min="1"
                    max="128000"
                    disabled={playground.isAnyLoading}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    onChange={(event) => playground.setSettings((prev) => ({ ...prev, "maxTokens": Number(event.currentTarget.value) }))}
                  />
                  <span className="text-xs font-normal text-muted-foreground">Maximum number of tokens to generate</span>
                </label>
              </section>

              <div className="h-px bg-border" />

              <section className="space-y-4">
                <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Additional Parameters</h3>
                <label className="grid gap-2 text-sm font-medium">
                  Request body JSON
                  <textarea
                    value={playground.additionalParametersInput}
                    rows={8}
                    spellCheck={false}
                    placeholder={'{\n  "seed": 1234,\n  "metadata": { "case": "repro" }\n}'}
                    disabled={playground.isAnyLoading}
                    className={`min-h-40 resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-50 ${
                      playground.additionalParametersError
                        ? "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30"
                        : ""
                    }`}
                    onChange={(event) => playground.setAdditionalParametersInput(event.currentTarget.value)}
                  />
                  <span className="text-xs font-normal text-muted-foreground">
                    Merged into the final request body after the selected scenario and settings. Values here can override
                    generated fields.
                  </span>
                  {(playground.additionalParametersError && (<>
                    <span className="text-xs font-normal text-destructive">{playground.additionalParametersError}</span>
                  </>))}
                </label>
              </section>

              <div className="h-px bg-border" />

              <section className="space-y-4">
                <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Penalties</h3>
                <label className="grid gap-2 text-sm font-medium">
                  <span className="flex items-center justify-between">
                    <span>Presence Penalty</span>
                    <span className="w-12 text-right text-sm text-muted-foreground">
                      {playground.settings.presencePenalty.toFixed(1)}
                    </span>
                  </span>
                  <input
                    value={playground.settings.presencePenalty}
                    type="range"
                    min="-2"
                    max="2"
                    step="0.1"
                    disabled={playground.isAnyLoading}
                    className="w-full accent-primary"
                    onChange={(event) => playground.setSettings((prev) => ({ ...prev, "presencePenalty": Number(event.currentTarget.value) }))}
                  />
                  <span className="text-xs font-normal text-muted-foreground">
                    Penalize tokens based on whether they appear in the text so far
                  </span>
                </label>
                <label className="grid gap-2 text-sm font-medium">
                  <span className="flex items-center justify-between">
                    <span>Frequency Penalty</span>
                    <span className="w-12 text-right text-sm text-muted-foreground">
                      {playground.settings.frequencyPenalty.toFixed(1)}
                    </span>
                  </span>
                  <input
                    value={playground.settings.frequencyPenalty}
                    type="range"
                    min="-2"
                    max="2"
                    step="0.1"
                    disabled={playground.isAnyLoading}
                    className="w-full accent-primary"
                    onChange={(event) => playground.setSettings((prev) => ({ ...prev, "frequencyPenalty": Number(event.currentTarget.value) }))}
                  />
                  <span className="text-xs font-normal text-muted-foreground">
                    Penalize tokens based on how frequently they appear
                  </span>
                </label>
              </section>

              <div className="h-px bg-border" />

              <section className="space-y-4">
                <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Reasoning</h3>
                <div className="space-y-2">
                  <p className="text-sm font-medium">Reasoning Effort</p>
                  <div className="flex gap-1 overflow-x-auto">
                    {(playground.REASONING_OPTIONS).map((option) => (<UiButton
                          size="sm"
                          variant="outline"
                          className={`flex-1 border-border/70 bg-card/30 text-muted-foreground shadow-none hover:bg-card/30 ${
                            playground.settings.reasoningEffort === option.value
                              ? option.value === "none"
                                ? "border-primary/35 bg-primary/10 text-primary hover:bg-primary/10"
                                : "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/10"
                              : ""
                          }`}
                          disabled={playground.isAnyLoading}
                          onClick={() => playground.setSettings((prev) => ({ ...prev, "reasoningEffort": option.value }))}
                        >
                          {option.label}
                        </UiButton>))}
                  </div>
                  <p className="text-xs text-muted-foreground">Enable extended thinking for reasoning models.</p>
                </div>
              </section>
            </div>
            <div className="border-t border-border p-5">
              <UiButton variant="outline" className="w-full" disabled={playground.isAnyLoading} onClick={playground.resetSettings}>
                <UiIcon name="i-lucide-rotate-ccw" className="size-4" />
                Reset to Defaults
              </UiButton>
            </div>
          </div>
        }
      />

      <div className="space-y-6">
        <div className="web-header-divider">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-xl font-semibold">Playground</h1>
            <div className="flex items-center gap-2">
              {(playground.isAnyLoading && (<>
                <UiButton type="button" variant="outline" size="sm" onClick={playground.stopAll}>
                  <span className="relative inline-flex">
                    <UiIcon name="i-lucide-square" className="size-3.5" />
                    {(playground.loopBadge ? (<span className="absolute -right-3 -top-2 rounded-full bg-primary px-1 py-0.5 text-[9px] font-semibold leading-none text-primary-foreground">
                          {playground.loopBadge}
                        </span>) : null)}
                  </span>
                  Stop all
                </UiButton>
              </>))}
              <UiButton
                type="button"
                variant="outline"
                size="sm"
                className="select-none"
                disabled={!playground.canRunPlayground}
                onClick={playground.onTap}
                onPointerDown={playground.onPress}
                onPointerUp={playground.pressRelease}
                onPointerLeave={playground.pressRelease}
                onPointerCancel={playground.pressRelease}
                onSelect={(event) => event.preventDefault()}
                onDragStart={(event) => event.preventDefault()}
                onContextMenu={(event) => event.preventDefault()}
              >
                <UiIcon name="i-lucide-play" className="size-4" />
                Start
              </UiButton>
              <UiTooltip text="Settings">
                <UiButton
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Settings"
                  onClick={() => playground.setSettingsOpen(true)}
                >
                  <UiIcon name="i-lucide-settings" className="size-4" />
                </UiButton>
              </UiTooltip>
            </div>
          </div>
        </div>

        <DataNotice error={playground.optionsQuery.error ?? undefined} />

        <div className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">Scenario</h2>
          <div className="flex flex-wrap gap-2">
            {playground.SCENARIOS.map((scenario) => (<button key={scenario.id}
                  type="button"
                  disabled={playground.isAnyLoading}
                  className={`flex h-auto min-w-[72px] cursor-pointer flex-col items-center gap-1 rounded-md border px-3 py-2 text-sm font-medium disabled:cursor-default disabled:pointer-events-none disabled:opacity-50 ${
                    playground.selectedScenario.id === scenario.id
                      ? scenario.isReasoning
                        ? "border-amber-500/35 bg-amber-500/10 text-amber-200"
                        : "border-primary/35 bg-primary/10 text-primary"
                      : scenario.isReasoning
                        ? "border-dashed border-amber-500/25 bg-card/30 text-muted-foreground"
                        : "border-border/70 bg-card/30 text-muted-foreground"
                  }`}
                  onClick={() => playground.selectScenario(scenario)}
                >
                  <UiIcon name={scenario.icon} className="size-4" />
                  <span className="text-xs">{scenario.name}</span>
                </button>))}
          </div>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
            aria-expanded={playground.familyPresetExpanded}
            onClick={() => playground.setFamilyPresetExpanded(!playground.familyPresetExpanded)}
          >
            <span className="text-sm font-medium text-muted-foreground">Family Preset</span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              {playground.familyPresets.length} groups
              <UiIcon
                name={playground.familyPresetExpanded ? "i-lucide-chevron-up" : "i-lucide-chevron-down"}
                className="size-4"
              />
            </span>
          </button>
          {(playground.familyPresetExpanded && playground.familyPresets.length > 0 && (<>
            <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
              {(playground.familyPresets).map((preset) => (<button
                    type="button"
                    disabled={playground.isAnyLoading}
                    className={`flex h-auto w-full min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-md border px-3 py-2 text-center text-sm font-medium disabled:cursor-default disabled:pointer-events-none disabled:opacity-50 sm:w-auto sm:min-w-[92px] ${
                      playground.activeFamilyPresets.includes(preset.family)
                        ? "border-primary/35 bg-primary/10 text-primary"
                        : "border-border/70 bg-card/30 text-muted-foreground"
                    }`}
                    onClick={() => playground.toggleFamily(preset.family)}
                  >
                    <span className="whitespace-normal break-words text-xs leading-tight">{preset.family}</span>
                    <span
                      className={
                        playground.activeFamilyPresets.includes(preset.family)
                          ? "text-[10px] leading-none text-primary/80"
                          : "text-[10px] leading-none text-muted-foreground"
                      }
                    >
                      {preset.models.length} models
                    </span>
                  </button>))}
            </div>
          </>))}
        </div>

        <div className="space-y-3">
          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
            aria-expanded={playground.providerPresetExpanded}
            onClick={() => playground.setProviderPresetExpanded(!playground.providerPresetExpanded)}
          >
            <span className="text-sm font-medium text-muted-foreground">Provider Preset</span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              {playground.providerPresets.length} providers
              <UiIcon
                name={playground.providerPresetExpanded ? "i-lucide-chevron-up" : "i-lucide-chevron-down"}
                className="size-4"
              />
            </span>
          </button>
          {(playground.providerPresetExpanded && playground.providerPresets.length > 0 && (<>
            <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
              {(playground.providerPresets).map((preset) => (<button
                    type="button"
                    disabled={playground.isAnyLoading}
                    className={`flex h-auto min-h-10 w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border px-3 py-2 text-center text-sm font-medium disabled:cursor-default disabled:pointer-events-none disabled:opacity-50 sm:w-auto sm:min-w-[92px] ${
                      playground.activeProviderPresets.includes(preset.provider)
                        ? "border-primary/35 bg-primary/10 text-primary"
                        : "border-border/70 bg-card/30 text-muted-foreground"
                    }`}
                    onClick={() => playground.toggleProvider(preset.provider)}
                  >
                    <span className="whitespace-normal break-words text-xs leading-tight">{labelOf(preset.provider)}</span>
                    {(playground.presetLabel(preset.accounts) ? (<span
                          className={
                            playground.activeProviderPresets.includes(preset.provider)
                              ? "text-[10px] leading-none text-primary/80"
                              : "text-[10px] leading-none text-muted-foreground"
                          }
                        >
                          {playground.presetLabel(preset.accounts)}
                        </span>) : null)}
                  </button>))}
            </div>
          </>))}
        </div>

        <div className="web-card-grid">
          {playground.panels.map((panel) => (<UiCard key={panel.id} className="relative flex h-[400px] flex-col gap-0 overflow-hidden border-border/70 bg-card/40 py-0 shadow-none">
                {(playground.panels.length > 1 && (<>
                  <UiTooltip text="Remove">
                    <UiButton
                      variant="ghost"
                      size="icon-xs"
                      className="absolute right-2 top-2 z-10 h-7 w-7 rounded-full bg-transparent p-0 text-muted-foreground"
                      aria-label="Remove comparison card"
                      onClick={() => playground.removePanel(panel.id)}
                    >
                      <UiIcon name="i-lucide-x" className="size-3.5" />
                    </UiButton>
                  </UiTooltip>
                </>))}

                <UiCardHeader
                  className={`flex-none gap-0 bg-muted/10 py-2 pl-3 ${playground.panels.length > 1 ? "pr-11" : "pr-3"}`}
                >
                  <UiPopover
                    open={playground.pickerOpen[panel.id] ?? false}
                    onOpenChange={(open) => (open ? playground.openPicker(panel) : playground.setPickerOpen((prev) => ({ ...prev, [panel.id]: false })))}
                    align="start"
                    contentClass="w-[340px] max-w-[calc(100vw-2rem)] p-0"
                    trigger={(triggerProps) => (
                      <UiButton
                        {...asButtonProps(triggerProps)}
                        type="button"
                        variant="ghost"
                        className="h-8 flex-1 justify-between bg-transparent px-0 font-normal shadow-none"
                        disabled={playground.responses[panel.id]?.isLoading}
                      >
                        {((panel.modelId ? playground.modelsById.get(panel.modelId) : undefined) ? (<span className="flex min-w-0 items-center gap-2">
                              {(playground.visionWarning(panel.modelId ? playground.modelsById.get(panel.modelId) : undefined) && (<>
                                <UiTooltip text="This model may not support vision input">
                                  <UiIcon name="i-lucide-triangle-alert" className="size-3.5 shrink-0 text-yellow-500" />
                                </UiTooltip>
                              </>))}
                              <span className="truncate">{(panel.modelId ? playground.modelsById.get(panel.modelId) : undefined)?.name}</span>
                              <UiBadge
                                variant="secondary"
                                className="shrink-0 whitespace-nowrap bg-muted/40 px-1.5 py-0 text-[10px] text-muted-foreground"
                              >
                                {playground.routeAccount(panel)
                                  ? labelOf(playground.accountsById.get(playground.routeAccount(panel) as string)?.provider ?? "")
                                  : playground.responses[panel.id]?.usedAccountId
                                    ? `Auto - ${labelOf(playground.accountsById.get(playground.responses[panel.id]?.usedAccountId ?? "")?.provider ?? "")}`
                                    : playground.panelProvider(panel)
                                      ? playground.scopedLabel(playground.panelProvider(panel) as string)
                                      : "Auto"}
                              </UiBadge>
                            </span>) : (<span className="text-muted-foreground">Select model...</span>))}
                        <UiIcon name="i-lucide-chevron-down" className="ml-1 size-3 shrink-0 opacity-50" />
                      </UiButton>
                    )}
                    content={
                      (playground.pickerStep[panel.id] === "routing" ? (<>
                        <div className="max-h-[420px] overflow-hidden">
                          <div className="flex items-center justify-between border-b px-2 py-1.5">
                            <UiButton
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 gap-1 px-2 text-xs"
                              onClick={() => {
                                playground.setPickerStep((prev) => ({ ...prev, [panel.id]: "model" }));
                                playground.setPendingModel((prev) => ({ ...prev, [panel.id]: null }));
                              }}
                            >
                              <UiIcon name="i-lucide-chevron-left" className="size-3.5" />
                              Models
                            </UiButton>
                            <p className="max-w-[220px] truncate text-xs font-medium">{playground.pendingModel[panel.id]}</p>
                          </div>
                          <div className="border-b p-2">
                            <input
                              value={playground.routeSearch[panel.id] ?? ""}
                              placeholder="Search provider or account..."
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs outline-none"
                              onChange={(event) => playground.searchRoutes(panel.id, event)}
                            />
                          </div>
                          <div className="max-h-[330px] overflow-y-auto p-1">
                            <p className="px-2 py-1.5 text-[11px] font-semibold text-muted-foreground">Routing</p>
                            <button
                              type="button"
                              className={`flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-left hover:bg-accent hover:text-accent-foreground ${
                                panel.modelId === playground.pendingModel[panel.id] && !panel.provider && !panel.accountId
                                  ? "bg-accent"
                                  : ""
                              }`}
                              onClick={() => playground.selectRoute(panel, { provider: null, accountId: null })}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-medium">Auto (load balancer)</p>
                                <p className="truncate text-[10px] text-muted-foreground">
                                  System chooses best provider account
                                </p>
                              </div>
                            </button>
                            {(playground.pendingProviders(panel)).map((provider) => (<button
                                  type="button"
                                  className={`flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-left hover:bg-accent hover:text-accent-foreground ${
                                    panel.modelId === playground.pendingModel[panel.id] && panel.provider === provider && !panel.accountId
                                      ? "bg-accent"
                                      : ""
                                  }`}
                                  onClick={() => playground.selectRoute(panel, { provider, accountId: null })}
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-medium">{playground.scopedLabel(provider)}</p>
                                    <p className="truncate text-[10px] text-muted-foreground">
                                      Load balance within {labelOf(provider)}
                                    </p>
                                  </div>
                                  <UiBadge variant="outline" className="ml-2 shrink-0 text-[10px]">
                                    {labelOf(provider)}
                                  </UiBadge>
                                </button>))}
                            {(playground.pendingAccounts(panel)).map((account) => (<button
                                  type="button"
                                  className={`flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-left hover:bg-accent hover:text-accent-foreground ${
                                    panel.modelId === playground.pendingModel[panel.id] && panel.accountId === account.id
                                      ? "bg-accent"
                                      : ""
                                  }`}
                                  onClick={() => playground.selectRoute(panel, { provider: null, accountId: account.id })}
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-medium">{playground.accountLabel(account)}</p>
                                    <p className="truncate text-[10px] text-muted-foreground">{labelOf(account.provider)}</p>
                                  </div>
                                  <div className="ml-2 flex shrink-0 items-center gap-1">
                                    {(playground.accountStatus(account) ? (<UiBadge variant="secondary" className="text-[10px]">
                                          {playground.accountStatus(account)}
                                        </UiBadge>) : null)}
                                    <UiBadge variant="outline" className="text-[10px]">
                                      {labelOf(account.provider)}
                                    </UiBadge>
                                  </div>
                                </button>))}
                          </div>
                        </div>
                      </>) : (<div className="max-h-[420px] overflow-hidden">
                            <div className="border-b p-2">
                              <input
                                value={playground.modelSearch[panel.id] ?? ""}
                                placeholder="Search models..."
                                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs outline-none"
                                onChange={(event) => playground.searchModels(panel.id, event)}
                              />
                            </div>
                            <div className="max-h-[360px] overflow-y-auto p-1">
                              {(playground.groupedModels(panel).length > 0 ? (<>
                                {(playground.groupedModels(panel)).map((group) => (<div className="py-1">
                                      <p className="px-2 py-1.5 text-[11px] font-semibold text-muted-foreground">
                                        {group.family}
                                      </p>
                                      {(group.models).map((model) => (<button
                                            type="button"
                                            className={`flex w-full cursor-pointer items-start gap-2 rounded-sm px-2 py-2 text-left hover:bg-accent hover:text-accent-foreground ${
                                              panel.modelId === model.id ? "bg-accent" : ""
                                            }`}
                                            onClick={() => playground.selectModel(panel, model.id)}
                                          >
                                            <div className="min-w-0 flex-1">
                                              <p className="truncate text-xs font-medium">{model.name}</p>
                                              <div className="mt-1 flex flex-wrap gap-1">
                                                {(model.providers).map((provider) => (<UiBadge variant="outline" className="h-4 px-1.5 text-[9px]">
                                                      {labelOf(provider)}
                                                    </UiBadge>))}
                                              </div>
                                            </div>
                                          </button>))}
                                    </div>))}
                              </>) : (<p className="px-2 py-6 text-center text-sm text-muted-foreground">No model found.</p>))}
                            </div>
                          </div>))
                    }
                  />
                </UiCardHeader>

                <UiCardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-0">
                  <div
                    ref={(element) => playground.bindScroll(panel.id, element)}
                    className="min-h-0 flex-1 overflow-y-auto bg-background/20 p-3"
                    onScroll={(event) => playground.onScroll(panel.id, event)}
                  >
                    {(playground.conversationMessages(panel.id).length > 0 && (<>
                      {(playground.systemPrompt(panel.id) && (<>
                        <pre className="mb-2 whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-muted-foreground">
                          {playground.systemPrompt(panel.id)}
                        </pre>
                      </>))}

                      {(playground.userMessages(panel.id)).map((message) => (<div className="mb-2 flex gap-2">
                            <div
                              className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${
                                message.role === "assistant" ? "bg-secondary/80" : "bg-primary/10"
                              }`}
                            >
                              <UiIcon
                                name={message.role === "assistant" ? "i-lucide-bot" : "i-lucide-user"}
                                className={`size-3 ${message.role === "assistant" ? "text-secondary-foreground" : "text-primary"}`}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`mb-1 text-[11px] font-medium ${
                                  message.role === "assistant" ? "text-muted-foreground" : "text-primary"
                                }`}
                              >
                                {message.role === "assistant" ? "Assistant" : "User"}
                              </p>
                              <div
                                className={`rounded-lg px-3 py-2 ${
                                  message.role === "assistant" ? "bg-card/50" : "bg-primary/10"
                                }`}
                              >
                                {(playground.extractMessageText(message.content) && (<>
                                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                                    {playground.extractMessageText(message.content)}
                                  </pre>
                                </>))}
                                {(playground.extractImageUrls(message.content).length > 0 && (<>
                                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {(playground.extractImageUrls(message.content)).map((url, imageIndex) => (<a
                                          href={url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="block overflow-hidden rounded border border-border"
                                        >
                                          <img
                                            src={url}
                                            alt={`Attached image ${imageIndex + 1}`}
                                            className="h-16 w-auto object-cover"
                                          />
                                        </a>))}
                                  </div>
                                </>))}
                              </div>
                            </div>
                          </div>))}
                    </>))}

                    {(playground.responses[panel.id]?.error && (<>
                      <div className="space-y-2">
                        <div
                          role="alert"
                          className="relative grid w-full grid-cols-[1rem_1fr] items-start gap-x-3 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive"
                        >
                          <UiIcon name="i-lucide-alert-circle" className="size-4 translate-y-0.5" />
                          <div className="min-w-0">
                            <p className="font-medium">Error</p>
                            <p className="break-words text-sm text-destructive/90">{playground.responses[panel.id]?.error}</p>
                          </div>
                          <UiTooltip text={playground.copiedError[panel.id] ? "Copied" : "Copy error"}>
                            <UiButton
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="absolute right-1.5 top-1.5 h-6 w-6 text-destructive/70 hover:text-destructive"
                              aria-label="Copy error"
                              onClick={() => void playground.copyError(panel.id)}
                            >
                              <UiIcon
                                name={playground.copiedError[panel.id] ? "i-lucide-check" : "i-lucide-copy"}
                                className="size-3.5"
                              />
                            </UiButton>
                          </UiTooltip>
                        </div>
                        {(panel.modelId && (<>
                          <UiButton
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full gap-1.5"
                            disabled={playground.responses[panel.id]?.isLoading}
                            onClick={() => void playground.retryPanel(panel.id)}
                          >
                            <UiIcon name="i-lucide-rotate-cw" className="size-3.5" />
                            Retry
                          </UiButton>
                        </>))}
                      </div>
                    </>))}

                    {(
                        panel.modelId &&
                        !playground.isChatScenario &&
                        (playground.responses[panel.id]?.content ||
                          playground.responses[panel.id]?.reasoning ||
                          playground.responses[panel.id]?.toolCalls?.length ||
                          playground.responses[panel.id]?.isLoading)
                       && (<>
                      <div className="mb-2 flex gap-2">
                        <div className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary/80">
                          <UiIcon name="i-lucide-bot" className="size-3 text-secondary-foreground" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="mb-1 text-[11px] font-medium text-muted-foreground">Assistant</p>
                          <div className="space-y-2">
                            {(playground.responses[panel.id]?.reasoning && (<>
                              <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-amber-100">
                                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                                  Reasoning
                                </p>
                                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                                  {playground.responses[panel.id]?.reasoning}
                                  {(playground.responses[panel.id]?.isLoading && !playground.responses[panel.id]?.content && (<>
                                    <span className="animate-pulse text-primary">▌</span>
                                  </>))}
                                </pre>
                              </div>
                            </>))}
                            {(playground.responses[panel.id]?.content && (<>
                              <div className="rounded-lg bg-card/50 px-3 py-2">
                                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                                  {playground.responses[panel.id]?.content}
                                  {(playground.responses[panel.id]?.isLoading && (<>
                                    <span className="animate-pulse text-primary">▌</span>
                                  </>))}
                                </pre>
                              </div>
                            </>))}
                            {(
                                !playground.responses[panel.id]?.content &&
                                !playground.responses[panel.id]?.reasoning &&
                                playground.responses[panel.id]?.isLoading
                               && (<>
                              <div className="rounded-lg bg-card/50 px-3 py-2">
                                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                                  <span className="animate-pulse text-primary">▌</span>
                                </pre>
                              </div>
                            </>))}
                            {((playground.responses[panel.id]?.toolCalls?.length ?? 0) > 0 && (<>
                              <div className="rounded-lg bg-muted/20 px-3 py-2">
                                <div className="mb-1.5 flex items-center gap-1.5">
                                  <UiIcon name="i-lucide-wrench" className="size-3 text-muted-foreground" />
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    Tool Calls
                                  </p>
                                </div>
                                <div className="space-y-1.5">
                                  {(playground.responses[panel.id]?.toolCalls ?? []).map((toolCall) => (<div className="rounded bg-background/70 px-2 py-1.5">
                                        <p className="text-[11px] font-semibold text-foreground">{toolCall.name}</p>
                                        <pre className="mt-0.5 whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-muted-foreground">
                                          {playground.formatToolArguments(toolCall.arguments)}
                                        </pre>
                                      </div>))}
                                </div>
                              </div>
                            </>))}
                          </div>
                        </div>
                      </div>
                    </>))}

                    {(
                        panel.modelId && playground.isChatScenario && playground.responses[panel.id]?.isLoading
                       && (<>
                      <div className="mb-2 flex gap-2">
                        <div className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary/80">
                          <UiIcon name="i-lucide-bot" className="size-3 text-secondary-foreground" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="mb-1 text-[11px] font-medium text-muted-foreground">Assistant</p>
                          <div className="space-y-2">
                            {(playground.responses[panel.id]?.reasoning && (<>
                              <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-amber-100">
                                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                                  Reasoning
                                </p>
                                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                                  {playground.responses[panel.id]?.reasoning}
                                  {(!playground.responses[panel.id]?.content && (<>
                                    <span className="animate-pulse text-primary">▌</span>
                                  </>))}
                                </pre>
                              </div>
                            </>))}
                            {(playground.responses[panel.id]?.content && (<>
                              <div className="rounded-lg bg-card/50 px-3 py-2">
                                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                                  {playground.responses[panel.id]?.content}
                                  <span className="animate-pulse text-primary">▌</span>
                                </pre>
                              </div>
                            </>))}
                            {(!playground.responses[panel.id]?.content && !playground.responses[panel.id]?.reasoning && (<>
                              <div className="rounded-lg bg-card/50 px-3 py-2">
                                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                                  <span className="animate-pulse text-primary">▌</span>
                                </pre>
                              </div>
                            </>))}
                          </div>
                        </div>
                      </div>
                    </>))}

                    {(
                        panel.modelId &&
                        !playground.responses[panel.id]?.isLoading &&
                        !playground.responses[panel.id]?.content &&
                        !playground.responses[panel.id]?.reasoning &&
                        !playground.responses[panel.id]?.error &&
                        !playground.responses[panel.id]?.toolCalls?.length &&
                        playground.conversationMessages(panel.id).length === 0
                       && (<>
                      <p className="py-8 text-center text-sm text-muted-foreground">Response will appear here</p>
                    </>))}
                  </div>

                  <div className="shrink-0 bg-muted/15 px-3 py-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Wait</span>
                      <div className="flex items-center gap-2">
                        <span className="font-medium tabular-nums">{playground.waitLabel(panel.id)}</span>
                        {(panel.modelId && playground.responses[panel.id]?.isLoading && (<>
                          <UiTooltip text="Stop">
                            <UiButton
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="h-5 w-5"
                              onClick={() => playground.stopPanel(panel.id)}
                            >
                              <UiIcon name="i-lucide-square" className="size-3" />
                            </UiButton>
                          </UiTooltip>
                        </>))}
                        {(
                            panel.modelId &&
                            !playground.responses[panel.id]?.isLoading &&
                            !playground.responses[panel.id]?.content &&
                            !playground.responses[panel.id]?.reasoning &&
                            !playground.responses[panel.id]?.error
                           && (<>
                          <UiTooltip text="Run">
                            <UiButton
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="h-5 w-5"
                              onClick={() => void playground.retryPanel(panel.id)}
                            >
                              <UiIcon name="i-lucide-play" className="size-3 fill-current" />
                            </UiButton>
                          </UiTooltip>
                        </>))}
                        {(
                            panel.modelId &&
                            !playground.responses[panel.id]?.isLoading &&
                            (playground.responses[panel.id]?.content ||
                              playground.responses[panel.id]?.reasoning ||
                              playground.responses[panel.id]?.error)
                           && (<>
                          <UiTooltip text="Retry">
                            <UiButton
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="h-5 w-5"
                              onClick={() => void playground.retryPanel(panel.id)}
                            >
                              <UiIcon name="i-lucide-rotate-cw" className="size-3" />
                            </UiButton>
                          </UiTooltip>
                        </>))}
                      </div>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="shrink-0 whitespace-nowrap text-muted-foreground">Account</span>
                      {(playground.accountLink(panel) ? (<UiTooltip text="Open account">
                            <a
                              href={playground.accountLink(panel) ?? undefined}
                              className="min-w-0 truncate text-right font-medium text-foreground underline-offset-2 hover:underline"
                            >
                              {playground.routeLabel(panel)}
                            </a>
                          </UiTooltip>) : (<span className="min-w-0 truncate text-right font-medium">{playground.routeLabel(panel)}</span>))}
                    </div>
                  </div>
                </UiCardContent>
              </UiCard>))}

          {(playground.canAddPanel && (<>
            <UiCard className="group h-[400px] overflow-hidden border border-dashed border-border/70 bg-card/20 p-0 shadow-none">
              <button
                type="button"
                className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 text-muted-foreground disabled:cursor-default disabled:opacity-50"
                aria-label="Add comparison card"
                onClick={playground.addPanel}
              >
                <span className="inline-flex size-10 items-center justify-center rounded-full bg-muted/20">
                  <UiIcon name="i-lucide-plus" className="size-4" />
                </span>
                <span className="text-sm font-medium">Add comparison</span>
              </button>
            </UiCard>
          </>))}
        </div>
      </div>
    </div>
  );
}

export default PlaygroundPage;
