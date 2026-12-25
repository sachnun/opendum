import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "~/lib/utils";

export interface UsageSparklineProps {
  values: number[];
  color: string;
  ariaLabel?: string;
  class?: string | string[];
  className?: string | string[];
  height?: number;
}

function sparkPath(values: number[], width: number, height: number): string {
  if (values.length === 0) return `M0,${height} L${width},${height}`;

  const max = Math.max(...values);
  const min = Math.min(...values);
  const step = values.length > 1 ? width / (values.length - 1) : 0;

  if (max === min) {
    const y = max === 0 ? height : height / 2;
    return values.map((_, index) => `${index === 0 ? "M" : "L"}${(index * step).toFixed(2)},${y.toFixed(2)}`).join(" ");
  }

  const range = max - min;
  return values
    .map((value, index) => {
      const x = index * step;
      const normalized = (value - min) / range;
      const y = height - normalized * height;
      return `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

export function UsageSparkline(props: UsageSparklineProps) {
  const [chartWidth, setChartWidth] = useState(120);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? element.getBoundingClientRect().width;
      setChartWidth(Math.max(1, Math.round(width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const height = props.height ?? 32;
  const path = useMemo(() => sparkPath(props.values, chartWidth, height), [props.values, chartWidth, height]);
  const areaPath = useMemo(() => (path ? `${path} L${chartWidth},${height} L0,${height} Z` : ""), [path, chartWidth, height]);

  return (
    <div ref={containerRef} className={cn("relative h-8 w-full", props.class, props.className)}>
      <svg
        viewBox={`0 0 ${chartWidth} ${height}`}
        className="h-full w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label={props.ariaLabel ?? "Usage trend"}
      >
        <path d={`M0,${height} L${chartWidth},${height}`} stroke="var(--border)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" />
        {areaPath && <path d={areaPath} fill={props.color} fillOpacity="0.18" stroke="none" />}
        {path && (
          <path d={path} stroke={props.color} strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
    </div>
  );
}
