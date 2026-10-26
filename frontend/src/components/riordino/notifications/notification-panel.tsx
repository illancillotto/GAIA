import { formatRiordinoDate, formatRiordinoLabel } from "@/components/riordino/shared/format";
import { cn } from "@/lib/cn";
import type { RiordinoNotification } from "@/types/riordino";

type RiordinoNotificationPanelProps = {
  items: RiordinoNotification[];
  unreadCount: number;
  busy: boolean;
  error: string | null;
  onCheckDeadlines: () => Promise<void>;
  onMarkRead: (notificationId: string) => Promise<void>;
};

export function RiordinoNotificationPanel({
  items,
  unreadCount,
  busy,
  error,
  onCheckDeadlines,
  onMarkRead,
}: RiordinoNotificationPanelProps) {
  return (
    <div className="absolute right-0 top-11 z-20 w-[360px] rounded-2xl border border-gray-100 bg-white p-3 shadow-xl">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">Notifiche riordino</p>
          <p className="text-xs text-gray-500">{unreadCount} non lette</p>
        </div>
        <button className="btn-secondary" disabled={busy} onClick={() => void onCheckDeadlines()} type="button">
          Verifica scadenze
        </button>
      </div>

      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}

      <div className="max-h-[420px] space-y-2 overflow-y-auto">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
            Nessuna notifica disponibile.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className={cn(
                "rounded-xl border px-3 py-3",
                item.is_read ? "border-gray-100 bg-white" : "border-[#D4E6DA] bg-[#F5FBF7]",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{item.message}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {formatRiordinoLabel(item.type)} • {formatRiordinoDate(item.created_at, true)}
                  </p>
                </div>
                {!item.is_read ? (
                  <button
                    className="text-xs font-medium text-[#1D4E35] transition hover:text-[#163A28]"
                    disabled={busy}
                    onClick={() => void onMarkRead(item.id)}
                    type="button"
                  >
                    Segna letta
                  </button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
