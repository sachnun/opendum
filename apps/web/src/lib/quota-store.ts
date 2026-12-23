import { useSyncExternalStore } from "react";
import type { AccountQuotaInfo } from "~/lib/api-types";

export interface QuotaSnapshot {
  quotaById: Record<string, AccountQuotaInfo>;
  errorById: Record<string, string>;
  loadingById: Record<string, boolean>;
}

let snapshot: QuotaSnapshot = {
  quotaById: {},
  errorById: {},
  loadingById: {},
};

const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getQuotaSnapshot(): QuotaSnapshot {
  return snapshot;
}

export function useQuotaStore(): QuotaSnapshot {
  return useSyncExternalStore(subscribe, getQuotaSnapshot, getQuotaSnapshot);
}

type Updater<T> = T | ((current: T) => T);

function resolve<T>(next: Updater<T>, current: T): T {
  return typeof next === "function" ? (next as (current: T) => T)(current) : next;
}

export function setQuotaById(next: Updater<Record<string, AccountQuotaInfo>>): void {
  quotaStore.setQuotaById(next);
}

export function setErrorById(next: Updater<Record<string, string>>): void {
  quotaStore.setErrorById(next);
}

export function setLoadingById(next: Updater<Record<string, boolean>>): void {
  quotaStore.setLoadingById(next);
}

export const quotaStore = {
  get quotaById(): Record<string, AccountQuotaInfo> {
    return snapshot.quotaById;
  },
  get errorById(): Record<string, string> {
    return snapshot.errorById;
  },
  get loadingById(): Record<string, boolean> {
    return snapshot.loadingById;
  },
  setQuotaById(next: Updater<Record<string, AccountQuotaInfo>>): void {
    snapshot = { ...snapshot, quotaById: resolve(next, snapshot.quotaById) };
    emit();
  },
  setErrorById(next: Updater<Record<string, string>>): void {
    snapshot = { ...snapshot, errorById: resolve(next, snapshot.errorById) };
    emit();
  },
  setLoadingById(next: Updater<Record<string, boolean>>): void {
    snapshot = { ...snapshot, loadingById: resolve(next, snapshot.loadingById) };
    emit();
  },
  reset(): void {
    snapshot = { quotaById: {}, errorById: {}, loadingById: {} };
    emit();
  },
};
