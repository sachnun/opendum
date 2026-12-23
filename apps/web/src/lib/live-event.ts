import type { AccountsData, LiveTopic, ModelsData, UsageData } from "@opendum/providers/contract";
import { useEffect, useRef } from "react";

export interface LiveTopicPayloads {
  points: { balance: number };
  accounts: AccountsData;
  models: ModelsData;
  usage: UsageData;
}

export type LiveTopicPayload<Topic extends LiveTopic> = LiveTopicPayloads[Topic];

type Handler<Topic extends LiveTopic> = (data: LiveTopicPayload<Topic>) => void;

const subscribers = new Map<LiveTopic, Set<Handler<LiveTopic>>>();

export function liveEventKey(topic: LiveTopic): string {
  return `web-live-${topic}`;
}

export function setLiveTopic<Topic extends LiveTopic>(topic: Topic, value: LiveTopicPayload<Topic>): void {
  subscribers.get(topic)?.forEach((handler) => {
    (handler as Handler<Topic>)(value);
  });
}

export function resetLiveEvents(): void {
  subscribers.clear();
}

export function useLiveEvent<Topic extends LiveTopic>(topic: Topic, handler: Handler<Topic>): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    let set = subscribers.get(topic);
    if (!set) {
      set = new Set();
      subscribers.set(topic, set);
    }
    const wrapped: Handler<LiveTopic> = (data) => {
      handlerRef.current(data as LiveTopicPayload<Topic>);
    };
    set.add(wrapped);
    return () => {
      set.delete(wrapped);
    };
  }, [topic]);
}
