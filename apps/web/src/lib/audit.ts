import { useSyncExternalStore } from "react";
import type { AuditInfo, MeData } from "~/lib/api-types";
import { dataKeys } from "~/lib/data-keys";
import { queryClient } from "~/lib/query-client";
import { quotaStore } from "~/lib/quota-store";

const emptyAuditInfo: AuditInfo = {
  active: false,
  readonly: false,
  user: null,
};

let meSnapshot: MeData | null = null;
let versionSnapshot = 0;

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

function setMe(next: MeData | null): void {
  meSnapshot = next;
  emit();
}

export function useAuditMe(): MeData | null {
  return useSyncExternalStore(subscribe, () => meSnapshot, () => meSnapshot);
}

export function useAuditRefreshVersion(): number {
  return useSyncExternalStore(subscribe, () => versionSnapshot, () => versionSnapshot);
}

export function syncMeFromQuery(): void {
  const entry = queryClient.getQueryData<MeData>(dataKeys.me);
  setMe(entry ?? null);
}

export function audit(): AuditInfo {
  return meSnapshot?.audit ?? emptyAuditInfo;
}

export function isAuditMode(): boolean {
  const info = audit();
  return info.active && Boolean(info.user);
}

export function auditUser() {
  return audit().user;
}

export function useIsAuditMode(): boolean {
  useAuditMe();
  return isAuditMode();
}

export function useAuditUser() {
  useAuditMe();
  return auditUser();
}

export async function refreshAfterAudit(): Promise<void> {
  versionSnapshot += 1;
  emit();
  quotaStore.reset();
  await queryClient.refetchQueries({ queryKey: dataKeys.me, exact: true });
  syncMeFromQuery();
}
