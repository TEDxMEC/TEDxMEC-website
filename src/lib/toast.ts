export type ToastType =
  | "default"
  | "success"
  | "error"
  | "warning"
  | "info"
  | "loading";

export type ToastOptions = {
  id?: string;
  description?: string;
  duration?: number;
  action?: { label: string; onClick: () => void };
};

export type ToastItem = ToastOptions & {
  id: string;
  type: ToastType;
  title: string;
  version: number;
  leaving: boolean;
};

export const leaveTime = 300;

const durations: Record<ToastType, number> = {
  default: 5000,
  success: 5000,
  info: 5000,
  warning: 10000,
  error: 10000,
  loading: Infinity,
};
const storageKey = "tedx-next-toast";
const empty: ToastItem[] = [];
const listeners = new Set<() => void>();
let toasts = empty;
let created = 0;

function publish(next: ToastItem[]) {
  toasts = next;
  listeners.forEach((listener) => listener());
}

function show(type: ToastType, title: string, options: ToastOptions = {}) {
  created += 1;
  const id = options.id ?? `toast-${created}`;
  const item: ToastItem = {
    duration: durations[type],
    ...options,
    id,
    type,
    title,
    version: created,
    leaving: false,
  };
  const showing = toasts.some((current) => current.id === id);
  publish(
    showing
      ? toasts.map((current) => (current.id === id ? item : current))
      : [item, ...toasts],
  );
  return id;
}

function dismiss(id: string) {
  const version = toasts.find((item) => item.id === id)?.version;
  publish(
    toasts.map((item) => (item.id === id ? { ...item, leaving: true } : item)),
  );
  window.setTimeout(
    () =>
      publish(
        toasts.filter((item) => item.id !== id || item.version !== version),
      ),
    leaveTime,
  );
}

export const toast = {
  message: (title: string, options?: ToastOptions) =>
    show("default", title, options),
  success: (title: string, options?: ToastOptions) =>
    show("success", title, options),
  error: (title: string, options?: ToastOptions) =>
    show("error", title, options),
  warning: (title: string, options?: ToastOptions) =>
    show("warning", title, options),
  info: (title: string, options?: ToastOptions) => show("info", title, options),
  loading: (title: string, options?: ToastOptions) =>
    show("loading", title, options),
  result: (
    error: { message: string } | null,
    done: string,
    failed: string,
    id?: string,
  ) =>
    error
      ? show("error", failed, { id, description: error.message })
      : show("success", done, { id }),
  dismiss,
};

export function toastAfterLoad(title: string, description?: string) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ title, description }));
  } catch {
    return;
  }
}

export function showSavedToast() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    sessionStorage.removeItem(storageKey);
    if (saved) toast.success(saved.title, { description: saved.description });
  } catch {
    return;
  }
}

export function watchToasts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const currentToasts = () => toasts;
export const noToasts = () => empty;
