import type { ToastState } from "../types";

export function ToastBanner({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  return (
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      className={`mb-4 rounded-xl border px-4 py-3 text-sm ${
        toast.tone === "error"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-indigo-200 bg-indigo-50 text-indigo-900"
      }`}
    >
      {toast.message}
    </div>
  );
}

export function ErrorCard({
  title,
  message,
  onRetry,
  onLogout,
  bgClass = "bg-slate-50",
}: {
  title: string;
  message: string;
  onRetry: () => void;
  onLogout: () => void;
  bgClass?: string;
}) {
  return (
    <div
      className={`min-h-screen ${bgClass} flex items-center justify-center p-6`}
    >
      <div className="max-w-md w-full rounded-xl bg-white border border-slate-200 p-6 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <p className="text-sm text-red-600">{message}</p>
        <div className="flex gap-2">
          <button
            onClick={onRetry}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
          >
            Retry
          </button>
          <button
            onClick={onLogout}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

export function PageSkeleton({
  cards = 8,
  columns = "sm:grid-cols-2 lg:grid-cols-4",
  bgClass = "bg-slate-50",
  withCharts = false,
}: {
  cards?: number;
  columns?: string;
  bgClass?: string;
  withCharts?: boolean;
}) {
  return (
    <div className={`min-h-screen ${bgClass} p-6 space-y-6 animate-pulse`}>
      <div className="h-8 w-64 rounded bg-slate-200" />
      <div className={`grid gap-4 ${columns}`}>
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-xl bg-white border border-slate-200"
          />
        ))}
      </div>
      {withCharts ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-64 rounded-xl bg-white border border-slate-200"
            />
          ))}
        </div>
      ) : (
        <div className="h-28 rounded-xl bg-white border border-slate-200" />
      )}
    </div>
  );
}
