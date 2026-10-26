"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { RiordinoNotificationPanel } from "@/components/riordino/notifications/notification-panel";
import { BellIcon } from "@/components/ui/icons";
import { checkRiordinoDeadlines, listRiordinoNotifications, markRiordinoNotificationRead } from "@/lib/riordino-api";
import { cn } from "@/lib/cn";
import { errorMessageOr } from "@/lib/presentation";
import type { RiordinoNotification } from "@/types/riordino";

type RiordinoNotificationBellProps = {
  token: string;
};

export function RiordinoNotificationBell({ token }: RiordinoNotificationBellProps) {
  const [items, setItems] = useState<RiordinoNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshNotifications = useCallback(async () => {
    try {
      const notifications = await listRiordinoNotifications(token);
      setItems(notifications);
      setError(null);
    } catch (currentError) {
      setError(errorMessageOr(currentError, "Impossibile caricare le notifiche"));
    }
  }, [token]);

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);

  const unreadCount = useMemo(() => items.filter((item) => !item.is_read).length, [items]);

  async function runActionAndRefresh(action: () => Promise<unknown>, fallbackMessage: string) {
    setBusy(true);
    try {
      await action();
      await refreshNotifications();
    } catch (currentError) {
      setError(errorMessageOr(currentError, fallbackMessage));
    } finally {
      setBusy(false);
    }
  }

  function handleMarkRead(notificationId: string) {
    return runActionAndRefresh(
      () => markRiordinoNotificationRead(token, notificationId),
      "Impossibile aggiornare la notifica",
    );
  }

  function handleCheckDeadlines() {
    return runActionAndRefresh(() => checkRiordinoDeadlines(token), "Impossibile verificare le scadenze");
  }

  return (
    <div className="relative">
      <button
        type="button"
        className={cn(
          "relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:border-[#8CB39D] hover:text-[#1D4E35]",
          isOpen ? "border-[#8CB39D] text-[#1D4E35]" : undefined,
        )}
        onClick={() => setIsOpen((current) => !current)}
        aria-label="Notifiche riordino"
      >
        <BellIcon className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#C84C2A] px-1 text-[10px] font-semibold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <RiordinoNotificationPanel
          items={items}
          unreadCount={unreadCount}
          busy={busy}
          error={error}
          onCheckDeadlines={handleCheckDeadlines}
          onMarkRead={handleMarkRead}
        />
      ) : null}
    </div>
  );
}
