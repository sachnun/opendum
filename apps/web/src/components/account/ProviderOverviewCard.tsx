import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { accountPath } from "@opendum/providers/provider-accounts";
import type { AccountOverviewData } from "~/lib/api-types";
import { useAuditRefreshVersion, useAuditUser, useIsAuditMode } from "~/lib/audit";
import {
  compactNumber,
  dailyPoints,
  durationPoints,
  formatDuration,
  hourLabel,
  prevDay,
  signedDuration,
  signedInteger,
  signedPercent,
  statValues,
  type StatDeltaTone,
  type StatMetric,
} from "~/lib/account-format";
import { ProviderPinButton } from "~/components/account/ProviderPinButton";
import { UsageSparkline } from "~/components/usage/UsageSparkline";
import { UsageStatMetric } from "~/components/usage/UsageStatMetric";
import { UiBadge } from "~/components/ui/UiBadge";
import { UiCard, UiCardContent, UiCardTitle } from "~/components/ui/UiCard";

type ProviderOverview = AccountOverviewData["summaries"][string];
type StatHit = { text: string; tone: StatDeltaTone; version: number };

export interface ProviderOverviewCardProps {
  provider: { key: string; slug: string; label: string };
  summary: ProviderOverview;
  pinned: boolean;
  readonly?: boolean;
  onToggled: (providerKey: string, pinned: boolean) => void;
}

function indicatorBadge(indicator: string) {
  if (indicator === "error") return { label: "Issue", class: "border-destructive/60 text-destructive" };
  if (indicator === "warning") return { label: "Unhealthy", class: "border-yellow-500 text-yellow-600" };
  return { label: "Healthy", class: "border-green-500 text-green-600" };
}

export function ProviderOverviewCard(props: ProviderOverviewCardProps) {
  const [statHitEffects, setStatHitEffects] = useState<Record<string, StatHit>>({});
  const previousStatValuesRef = useRef<Record<string, number> | null>(null);
  const previousAnimationKeyRef = useRef<string | null>(null);
  const baselineContextKeyRef = useRef<string | null>(null);
  const auditRefreshVersion = useAuditRefreshVersion();
  const auditMode = useIsAuditMode();
  const auditUser = useAuditUser();

  const duration = durationPoints(props.summary.stats.durationLast24Hours);
  const durationValues = duration.map((point) => point.avgDuration ?? 0);
  const dailyValues = dailyPoints(props.summary.stats.dailyRequests).map((point) => point.count);
  const durationLabelPoints = (() => {
    const tickCount = Math.min(5, duration.length);
    const indexes = Array.from(
      new Set(Array.from({ length: tickCount }, (_, index) => Math.round((index / (tickCount - 1 || 1)) * (duration.length - 1))))
    );
    return indexes.map((index) => duration[index]).filter(Boolean);
  })();

  const badge = props.summary.active > 0 ? indicatorBadge(props.summary.indicator) : null;
  const connected = props.summary.connected > 0;
  const usageChartColor = connected ? "var(--chart-1)" : "var(--muted-foreground)";
  const chartColorAlt = connected ? "var(--chart-2)" : "var(--muted-foreground)";

  const statMetrics: StatMetric[] = [
    {
      key: "totalRequests",
      label: "Requests",
      value: props.summary.stats.totalRequests.toLocaleString(),
      numericValue: props.summary.stats.totalRequests,
      formatDelta: signedInteger,
    },
    {
      key: "totalTokens",
      label: "Token",
      value: compactNumber(props.summary.stats.totalTokens),
      numericValue: props.summary.stats.totalTokens,
      formatDelta: signedInteger,
    },
    {
      key: "successRate",
      label: "Success",
      value: props.summary.stats.successRate === null ? "-" : `${props.summary.stats.successRate}%`,
      numericValue: props.summary.stats.successRate ?? Number.NaN,
      formatDelta: signedPercent,
    },
    {
      key: "avgDuration",
      label: "Latency",
      value: formatDuration(props.summary.stats.avgDurationLastDay),
      numericValue: props.summary.stats.avgDurationLastDay ?? Number.NaN,
      formatDelta: signedDuration,
      getTone: (delta) => (delta > 0 ? "negative" : "positive"),
    },
  ];

  const userKey = auditMode ? `audit:${auditUser?.id ?? ""}` : "self";
  const animationKey = `${props.provider.key}:${userKey}:${auditRefreshVersion}`;

  const stats = statMetrics.map((stat) => ({ ...stat, hit: statHitEffects[stat.key] }));
  const statValuesKey = statMetrics.map((item) => `${item.key}:${item.numericValue}`).join("|");

  useEffect(() => {
    const nextValues = statValues(statMetrics);
    const previousValues = previousStatValuesRef.current;
    const previousContextKey = previousAnimationKeyRef.current;
    const contextChanged = previousContextKey !== animationKey;

    if (contextChanged) {
      previousStatValuesRef.current = nextValues;
      previousAnimationKeyRef.current = animationKey;
      baselineContextKeyRef.current = previousContextKey === null ? null : animationKey;
      setStatHitEffects({});
      return;
    }

    if (!previousValues || baselineContextKeyRef.current === animationKey) {
      previousStatValuesRef.current = nextValues;
      baselineContextKeyRef.current = null;
      return;
    }

    setStatHitEffects((currentEffects) => {
      const nextHitEffects = { ...currentEffects };

      for (const item of statMetrics) {
        const currentValue = nextValues[item.key];
        const previousValue = previousValues[item.key];

        if (currentValue === undefined || previousValue === undefined) continue;

        const delta = currentValue - previousValue;
        if (!Number.isFinite(delta) || Math.abs(delta) < 0.0001) continue;

        nextHitEffects[item.key] = {
          text: item.formatDelta(delta),
          tone: item.getTone?.(delta) ?? (delta > 0 ? "positive" : "negative"),
          version: (nextHitEffects[item.key]?.version ?? 0) + 1,
        };
      }

      return nextHitEffects;
    });
    previousStatValuesRef.current = nextValues;
    previousAnimationKeyRef.current = animationKey;
  }, [animationKey, statValuesKey]);

  return (
    <UiCard className="group relative h-full gap-3 border-transparent bg-transparent p-0 shadow-none transition-colors">
      <Link
        to={accountPath(props.provider.slug) as never}
        className="absolute inset-0 z-10 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        aria-label={`Open ${props.provider.label} accounts`}
      />

      <div className="pointer-events-none relative z-20 flex items-start justify-between gap-2">
        <div className="flex items-center gap-1">
          <ProviderPinButton
            className="pointer-events-auto"
            providerKey={props.provider.key}
            pinned={props.pinned}
            readonly={props.readonly}
            onToggled={props.onToggled}
          />
          <UiCardTitle className="text-base">{props.provider.label}</UiCardTitle>
          {props.summary.connected > 0 && (
            <UiBadge variant="outline" className="text-xs">
              {props.summary.active}/{props.summary.connected}
            </UiBadge>
          )}
        </div>
        {badge && (
          <UiBadge variant="outline" className={badge.class}>
            {badge.label}
          </UiBadge>
        )}
      </div>

      <UiCardContent className="pointer-events-none relative z-20 p-0">
        <div className="space-y-2 rounded-md border border-border/70 p-2.5 transition-colors group-hover:border-border">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1.5">
            {stats.map((stat) => (
              <UsageStatMetric key={stat.key} label={stat.label} value={stat.value} delta={stat.hit?.text} deltaKey={stat.hit?.version} deltaTone={stat.hit?.tone} />
            ))}
          </div>
          <div>
            <UsageSparkline
              values={durationValues}
              color={chartColorAlt}
              ariaLabel={`Average duration trend for ${props.provider.label} over last 24 hours`}
              className="h-6"
              height={24}
            />
            <div className="mt-0.5 grid grid-cols-5 text-[9px]">
              {durationLabelPoints.map((point, index) => (
                <span key={index} className={`truncate text-center ${prevDay(point.time) ? "text-muted-foreground" : "text-foreground/80"}`}>
                  {hourLabel(point.time)}
                </span>
              ))}
            </div>
          </div>
          <UsageSparkline values={dailyValues} color={usageChartColor} ariaLabel={`Requests trend for ${props.provider.label}`} />
        </div>
      </UiCardContent>
    </UiCard>
  );
}
