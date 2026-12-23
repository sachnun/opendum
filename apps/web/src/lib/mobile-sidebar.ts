import { useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type SyntheticEvent } from "react";

const CLOSE_THRESHOLD_PX = 96;

export function useMobileSidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const swipeStartXRef = useRef<number | null>(null);
  const swipePointerIdRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const swipeResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragXRef = useRef(0);
  const isDraggingRef = useRef(false);

  function updateDragX(next: number): void {
    dragXRef.current = next;
    setDragX(next);
  }

  function updateIsDragging(next: boolean): void {
    isDraggingRef.current = next;
    setIsDragging(next);
  }

  function resetSwipe() {
    if (swipeResetTimerRef.current) {
      clearTimeout(swipeResetTimerRef.current);
      swipeResetTimerRef.current = null;
    }

    swipeStartXRef.current = null;
    swipePointerIdRef.current = null;
    updateIsDragging(false);
    updateDragX(0);
  }

  function closeMobileSidebar(raw?: unknown) {
    const keepDragOffset = (raw as { keepDragOffset?: boolean } | undefined)?.keepDragOffset ?? false;
    setMobileOpen(false);

    if (keepDragOffset) {
      swipeStartXRef.current = null;
      swipePointerIdRef.current = null;
      updateIsDragging(false);
      swipeResetTimerRef.current = setTimeout(resetSwipe, 350);
      return;
    }

    resetSwipe();
  }

  function openMobileSidebar() {
    resetSwipe();
    setMobileOpen(true);
  }

  function overlayClick(event: ReactMouseEvent) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (isDraggingRef.current || dragXRef.current !== 0) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    closeMobileSidebar();
  }

  function sheetPointerDown(event: SyntheticEvent) {
    if (swipeStartXRef.current === null) return;
    event.preventDefault();
  }

  function overlayPointerDown(event: ReactPointerEvent) {
    if (!mobileOpen) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    swipeStartXRef.current = event.clientX;
    swipePointerIdRef.current = event.pointerId;
    updateIsDragging(false);
    updateDragX(0);
  }

  function overlayPointerMove(event: ReactPointerEvent) {
    if (swipeStartXRef.current === null || swipePointerIdRef.current !== event.pointerId) return;

    const deltaX = event.clientX - swipeStartXRef.current;
    if (deltaX >= 0) {
      if (isDraggingRef.current) event.preventDefault();
      updateDragX(0);
      return;
    }

    updateIsDragging(true);
    updateDragX(deltaX);
    event.preventDefault();
  }

  function finishSwipe(event?: ReactPointerEvent) {
    if (event && swipePointerIdRef.current !== event.pointerId) return;

    const wasDragging = isDraggingRef.current;
    const shouldClose = Math.abs(dragXRef.current) >= CLOSE_THRESHOLD_PX;
    if (shouldClose) {
      closeMobileSidebar({ keepDragOffset: true });
      return;
    }

    resetSwipe();
    suppressClickRef.current = wasDragging;
  }

  return {
    mobileOpen,
    dragX,
    isDragging,
    openMobileSidebar,
    closeMobileSidebar,
    resetSwipe,
    overlayClick,
    sheetPointerDown,
    overlayPointerDown,
    overlayPointerMove,
    finishSwipe,
  };
}
