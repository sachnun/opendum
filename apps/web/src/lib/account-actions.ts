import { useEffect, useRef, useState, type PointerEvent, type SyntheticEvent } from "react";
import type { Account } from "~/lib/account-format";
import type { AccountUpdateData } from "~/lib/api-types";
import { api } from "~/api";

type TemporaryOffUnit = "minutes" | "hours" | "days";

const LONG_PRESS_MS = 600;

export const TEMPORARY_OFF_UNITS: Array<{ value: TemporaryOffUnit; label: string; multiplier: number }> = [
  { value: "minutes", label: "Minutes", multiplier: 60 * 1000 },
  { value: "hours", label: "Hours", multiplier: 60 * 60 * 1000 },
  { value: "days", label: "Days", multiplier: 24 * 60 * 60 * 1000 },
];

export interface AccountActionsHandlers {
  onActiveUpdated: (data: AccountUpdateData) => void;
  onTemporarilyDisabled: (data: AccountUpdateData) => void;
  onRenamed: (data: AccountUpdateData) => void;
  onDeleted: (id: string) => void;
}

export function useAccountActions(account: Account, readonly: boolean, handlers: AccountActionsHandlers) {
  const [isToggling, setIsToggling] = useState(false);
  const [isTemporaryDisabling, setIsTemporaryDisabling] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editName, setEditName] = useState(account.name);
  const [temporaryOffAmount, setTemporaryOffAmount] = useState(30);
  const [temporaryOffUnit, setTemporaryOffUnit] = useState<TemporaryOffUnit>("minutes");
  const [temporaryOffError, setTemporaryOffError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const suppressNextToggleRef = useRef(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accountRef = useRef(account);
  accountRef.current = account;
  const stateRef = useRef({ isToggling, isTemporaryDisabling });
  stateRef.current = { isToggling, isTemporaryDisabling };

  useEffect(() => {
    setEditName(account.name);
  }, [account.name]);

  useEffect(() => {
    if (!dialogOpen) return;
    setTemporaryOffAmount(30);
    setTemporaryOffUnit("minutes");
    setTemporaryOffError("");
  }, [dialogOpen]);

  function offUntil(): Date | null {
    const amount = Number(temporaryOffAmount);
    if (!Number.isFinite(amount) || amount < 1) return null;

    const unit = TEMPORARY_OFF_UNITS.find((entry) => entry.value === temporaryOffUnit);
    if (!unit) return null;

    return new Date(Date.now() + Math.floor(amount) * unit.multiplier);
  }

  function clearLongPress() {
    if (!longPressTimerRef.current) return;
    clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = null;
  }

  function startLongPress(event: PointerEvent) {
    if (readonly) return;
    if (!accountRef.current.isActive || stateRef.current.isToggling || stateRef.current.isTemporaryDisabling) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    clearLongPress();
    longPressTimerRef.current = setTimeout(() => {
      suppressNextToggleRef.current = true;
      setDialogOpen(true);
      clearLongPress();
    }, LONG_PRESS_MS);
  }

  function finishLongPress() {
    clearLongPress();
  }

  function toggleClick(event: SyntheticEvent) {
    if (!suppressNextToggleRef.current) return;

    event.preventDefault();
    event.stopPropagation();
    setTimeout(() => {
      suppressNextToggleRef.current = false;
    }, 0);
  }

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  async function toggleActive() {
    if (readonly) return;
    if (suppressNextToggleRef.current) {
      suppressNextToggleRef.current = false;
      return;
    }

    setIsToggling(true);
    const result = await api.accounts.update({ id: account.id, isActive: !account.isActive });
    setIsToggling(false);
    if (result.success) handlers.onActiveUpdated(result.data);
  }

  async function disableTemporarily() {
    if (readonly) return;
    const disabledUntil = offUntil();
    if (!disabledUntil) {
      setTemporaryOffError("Please choose at least 1 minute, hour, or day.");
      return;
    }

    setIsTemporaryDisabling(true);
    setTemporaryOffError("");
    const result = await api.accounts.update({ id: account.id, disabledUntil: disabledUntil.toISOString() });
    setIsTemporaryDisabling(false);
    if (!result.success) {
      setTemporaryOffError(result.error);
      return;
    }
    setDialogOpen(false);
    handlers.onTemporarilyDisabled(result.data);
  }

  async function renameAccount() {
    if (readonly) return;
    setSavingName(true);
    const result = await api.accounts.update({ id: account.id, name: editName });
    setSavingName(false);
    if (result.success) handlers.onRenamed(result.data);
  }

  async function deleteAccount() {
    if (readonly) return;
    setDeleting(true);
    const result = await api.accounts.delete({ id: account.id });
    setDeleting(false);
    if (result.success) handlers.onDeleted(account.id);
  }

  return {
    isToggling,
    isTemporaryDisabling,
    savingName,
    deleting,
    editName,
    setEditName,
    temporaryOffAmount,
    setTemporaryOffAmount,
    temporaryOffUnit,
    setTemporaryOffUnit,
    temporaryOffError,
    dialogOpen,
    setDialogOpen,
    offUntil,
    startLongPress,
    finishLongPress,
    toggleClick,
    toggleActive,
    disableTemporarily,
    renameAccount,
    deleteAccount,
  };
}
