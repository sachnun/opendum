import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "~/lib/utils";

export interface UiMarqueeProps {
  text: string;
  speed?: number;
  class?: string | string[];
  className?: string | string[];
}

export function UiMarquee(props: UiMarqueeProps) {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const contentRef = useRef<HTMLSpanElement | null>(null);
  const [distance, setDistance] = useState(0);

  useEffect(() => {
    const measure = () => {
      const root = rootRef.current;
      const content = contentRef.current;
      if (!root || !content) return;
      setDistance(Math.max(0, Math.ceil(content.scrollWidth - root.clientWidth)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (rootRef.current) observer.observe(rootRef.current);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!props.text) return;
    queueMicrotask(() => {
      const root = rootRef.current;
      const content = contentRef.current;
      if (!root || !content) return;
      setDistance(Math.max(0, Math.ceil(content.scrollWidth - root.clientWidth)));
    });
  }, [props.text]);

  const style: CSSProperties | undefined =
    distance <= 0
      ? undefined
      : ({
          "--opendum-marquee-distance": `-${distance}px`,
          "--opendum-marquee-duration": `${Math.max(4, distance / (props.speed ?? 28))}s`,
        } as CSSProperties);

  return (
    <span ref={rootRef} className={cn("block min-w-0 overflow-hidden", props.class, props.className)}>
      <span ref={contentRef} className={cn("inline-block whitespace-nowrap", distance > 0 && "opendum-marquee")} style={style}>
        {props.text}
      </span>
    </span>
  );
}
