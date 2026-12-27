"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { useUiStore } from "@/lib/stores/ui-store";

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: TriangleAlert,
  info: Info,
};

const BORDER_ACCENT = {
  success: "border-l-[var(--status-success)]",
  error: "border-l-[var(--status-danger)]",
  warning: "border-l-[var(--status-warning)]",
  info: "border-l-[var(--status-info)]",
};

export function ToastViewport() {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  React.useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((t) => setTimeout(() => dismissToast(t.id), 4500));
    return () => timers.forEach(clearTimeout);
  }, [toasts, dismissToast]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex w-[min(92vw,360px)] flex-col gap-2"
    >
      {toasts.map((t) => {
        const Icon = ICONS[t.variant];
        return (
          <div
            key={t.id}
            className={`flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] border-l-4 ${BORDER_ACCENT[t.variant]} bg-[var(--bg-elevated)] p-3.5 shadow-[var(--shadow-lg)]`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[var(--text-primary)]">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
