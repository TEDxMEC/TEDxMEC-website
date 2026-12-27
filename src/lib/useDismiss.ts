import { useEffect, useEffectEvent, type RefObject } from "react";

const openPopups: object[] = [];

export function useDismiss({
  open,
  onClose,
  popup,
  trigger,
}: {
  open: boolean;
  onClose: () => void;
  popup: RefObject<HTMLElement | null>;
  trigger?: RefObject<HTMLElement | null>;
}) {
  const onPointerDown = useEffectEvent((event: PointerEvent) => {
    const target = event.target as Node;
    if (popup.current?.contains(target) || trigger?.current?.contains(target))
      return;
    if (target instanceof Element && target.closest("[data-toaster]")) return;
    onClose();
  });

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    onClose();
    trigger?.current?.focus();
  });

  useEffect(() => {
    if (!open) return;
    const popupId = {};
    openPopups.push(popupId);
    const isOnTop = () => openPopups.at(-1) === popupId;
    const pointer = (event: PointerEvent) => {
      if (isOnTop()) onPointerDown(event);
    };
    const key = (event: KeyboardEvent) => {
      if (isOnTop() && !event.defaultPrevented) onKeyDown(event);
    };
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", key, true);
    return () => {
      openPopups.splice(openPopups.indexOf(popupId), 1);
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
}
