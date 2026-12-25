import { useEffect, useRef, useState } from "react";
import type { ModelStats } from "@opendum/models/stats";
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
import { UsageSparkline } from "~/components/usage/UsageSparkline";
import { UsageStatMetric } from "~/components/usage/UsageStatMetric";

type StatHit = { text: string; tone: StatDeltaTone; version: number };

export interface ModelStatsPanelProps {
  stats: ModelStats;
  label: string;
  compact?: boolean;
  disabled?: boolean;
  animateDeltas?: boolean;
  statsMap?: Record<string, ModelStats>;
  modelId?: string;
}

export function ModelStatsPanel(props: ModelStatsPanelProps) {
  const resolvedStats = ((() => {
    if (props.modelId && props.statsMap) {
      const mapped = props.statsMap[props.modelId];
      if (mapped) return mapped;
    }
    return props.stats;
  })());

  const [statHitEffects, setStatHitEffects] = useState<Record<string, StatHit>>({});
  const previousStatValuesRef = useRef<Record<string, number> | null>(null);
  const previousAnimationKeyRef = useRef<string | null>(null);
  const baselineContextKeyRef = useRef<string | null>(null);
  const auditRefreshVersion = useAuditRefreshVersion();
  const auditMode = useIsAuditMode();
  const auditUser = useAuditUser();

  const dailyValues = ((() => dailyPoints(resolvedStats.dailyRequests).map((point) => point.count))());
  const duration = ((() => durationPoints(resolvedStats.durationLast24Hours))());
  const durationValues = ((() => duration.map((point) => point.avgDuration ?? 0))());
  const usageChartColor = () => (props.disabled ? "var(--muted-foreground)" : "var(--chart-1)");
  const durationChartColor = () => (props.disabled ? "var(--muted-foreground)" : "var(--chart-2)");
  const durationLabelPoints = ((() => {
    const points = duration;
    const tickCount = Math.min(5, points.length);
    const indexes = Array.from(
      new Set(Array.from({ length: tickCount }, (_, index) => Math.round((index / (tickCount - 1 || 1)) * (points.length - 1))))
    );
    return indexes.map((index) => points[index]).filter(Boolean) as Array<{ time: string; avgDuration: number | null }>;
  })());

  const statMetrics: StatMetric[] = ((() => [
    {
      key: "totalRequests",
      label: "Requests",
      value: resolvedStats.totalRequests.toLocaleString(),
      numericValue: resolvedStats.totalRequests,
      formatDelta: signedInteger,
    },
    {
      key: "totalTokens",
      label: "Token",
      value: compactNumber(resolvedStats.totalTokens),
      numericValue: resolvedStats.totalTokens,
      formatDelta: signedInteger,
    },
    {
      key: "successRate",
      label: "Success",
      value: resolvedStats.successRate === null ? "-" : `${resolvedStats.successRate}%`,
      numericValue: resolvedStats.successRate ?? Number.NaN,
      formatDelta: signedPercent,
    },
    {
      key: "avgDuration",
      label: "Latency",
      value: formatDuration(resolvedStats.avgDurationLastDay),
      numericValue: resolvedStats.avgDurationLastDay ?? Number.NaN,
      formatDelta: signedDuration,
      getTone: (delta) => (delta > 0 ? "negative" : "positive"),
    },
  ])());

  const userKey = auditMode ? `audit:${auditUser?.id ?? ""}` : "self";
  const animationKey = `${props.label}:${userKey}:${auditRefreshVersion}`;

  const usageStats = ((() =>
    statMetrics.map((stat) => ({ ...stat, hit: props.animateDeltas === false ? undefined : statHitEffects[stat.key] }))
  )());

  const statValuesKey = statMetrics.map((item) => `${item.key}:${item.numericValue}`).join("|");

  useEffect(() => {
    const items = statMetrics;
    const contextKey = animationKey;
    const animateDeltas = props.animateDeltas;
    const nextValues = statValues(items);

    if (animateDeltas === false) {
      previousStatValuesRef.current = nextValues;
      previousAnimationKeyRef.current = contextKey;
      baselineContextKeyRef.current = null;
      setStatHitEffects({});
      return;
    }

    const previousValues = previousStatValuesRef.current;
    const previousContextKey = previousAnimationKeyRef.current;
    const contextChanged = previousContextKey !== contextKey;

    if (contextChanged) {
      previousStatValuesRef.current = nextValues;
      previousAnimationKeyRef.current = contextKey;
      baselineContextKeyRef.current = previousContextKey === null ? null : contextKey;
      setStatHitEffects({});
      return;
    }

    if (!previousValues || baselineContextKeyRef.current === contextKey) {
      previousStatValuesRef.current = nextValues;
      baselineContextKeyRef.current = null;
      return;
    }

    setStatHitEffects((currentEffects) => {
      const nextHitEffects = { ...currentEffects };

      for (const item of items) {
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
    previousAnimationKeyRef.current = contextKey;
  }, [animationKey, statValuesKey, props.animateDeltas]);

  useEffect(() => {
    previousStatValuesRef.current = statValues(statMetrics);
    setStatHitEffects({});
  }, [props.label]);

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1.5">
        {usageStats.map((stat) => (<UsageStatMetric key={stat.key}
              label={stat.label}
              value={stat.value}
              compact={props.compact}
              delta={stat.hit?.text}
              deltaKey={stat.hit?.version}
              deltaTone={stat.hit?.tone}
            />))}
      </div>

      <div>
        <UsageSparkline
          values={durationValues}
          color={durationChartColor()}
          ariaLabel={`Average duration trend for ${props.label} over last 24 hours`}
          className="h-6"
          height={24}
        />
        <div className="mt-0.5 grid grid-cols-5 text-[9px]">
          {durationLabelPoints.map((point, index) => (<span key={index} className={`truncate text-center ${prevDay(point.time) ? "text-muted-foreground" : "text-foreground/80"}`}>
                {hourLabel(point.time)}
              </span>))}
        </div>
      </div>

      <UsageSparkline values={dailyValues} color={usageChartColor()} ariaLabel={`Requests trend for ${props.label}`} />
    </div>
  );
}
