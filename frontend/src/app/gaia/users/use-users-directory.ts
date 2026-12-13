import { useCallback, useEffect, useState } from "react";

import { canManageGaiaUsers } from "@/components/layout/navigation";
import { getCurrentUser, getPresenceSummary, listAllApplicationUsers, listSectionCatalog } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { managedUsers } from "@/lib/user-management-policy";
import type { ApplicationUser, CurrentUser, SectionResponse, UserPresenceSummary } from "@/types/api";

export type Notice = { tone: "success" | "danger"; message: string };
export type Notify = (tone: Notice["tone"], message: string) => void;

type DirectoryData = {
  currentUser: CurrentUser | null;
  users: ApplicationUser[];
  sections: SectionResponse[];
  presence: UserPresenceSummary;
  loading: boolean;
};

const emptyPresence: UserPresenceSummary = { window_minutes: 15, active_users: 0, visible_users: 0, items: [], by_module: [] };
const emptyData: DirectoryData = { currentUser: null, users: [], sections: [], presence: emptyPresence, loading: true };

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function loadUsers(token: string, currentUser: CurrentUser | null) {
  const [items, presence] = await Promise.all([
    listAllApplicationUsers(token),
    getPresenceSummary(token, { windowMinutes: 15 }).catch(() => emptyPresence),
  ]);
  return { users: managedUsers(items, currentUser), presence };
}

async function loadDirectory(token: string): Promise<Partial<DirectoryData>> {
  const currentUser = await getCurrentUser(token);
  if (!canManageGaiaUsers(currentUser)) return { currentUser };
  const [directory, sections] = await Promise.all([
    loadUsers(token, currentUser),
    listSectionCatalog(token, { activeOnly: true }),
  ]);
  return { currentUser, sections, ...directory };
}

export function useUsersDirectory(notify: Notify) {
  const [data, setData] = useState(emptyData);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    loadDirectory(token)
      .then((loaded) => setData((current) => ({ ...current, ...loaded })))
      .catch((error: unknown) => notify("danger", errorMessage(error, "Errore caricamento utenti GAIA")))
      .finally(() => setData((current) => ({ ...current, loading: false })));
  }, [notify]);

  const { currentUser } = data;
  const reload = useCallback(async (token: string) => {
    const directory = await loadUsers(token, currentUser);
    setData((current) => ({ ...current, ...directory }));
  }, [currentUser]);

  return { ...data, reload };
}

/** Esegue un'azione con il token di sessione, segnalando l'esito. */
export function useSessionAction(notify: Notify) {
  const [busy, setBusy] = useState(false);

  async function run(action: (token: string) => Promise<string>, fallback: string): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) {
      notify("danger", "Sessione scaduta: accedi di nuovo.");
      return;
    }
    setBusy(true);
    try {
      notify("success", await action(token));
    } catch (error) {
      notify("danger", errorMessage(error, fallback));
    } finally {
      setBusy(false);
    }
  }

  return { busy, run };
}
