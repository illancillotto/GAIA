"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";

import { useRequestedItem } from "./directory-ui";
import { useUsersDirectory, type Notice, type Notify } from "./use-users-directory";
import { UserCreateDrawer } from "./user-create-drawer";
import { UserEditDrawer, type EditTab } from "./user-edit-drawer";
import { buildRows, emptyFilters, filterRows, moduleOptions, type UserRow } from "./user-model";
import { UsersDirectory } from "./users-directory";
import { ProtectedPage } from "@/components/app/protected-page";
import { CloseIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { clearPresenceAction, recordPresenceAction } from "@/lib/presence-actions";
import { assignableRoles, delegableModules, userManagementAccess } from "@/lib/user-management-policy";

type OpenPanel = { kind: "create" } | { kind: "edit"; userId: number; tab: EditTab } | null;

const NOTICE_DURATION_MS = { success: 3500, danger: 8000 };

function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const notify = useCallback<Notify>((tone, message) => setNotice({ tone, message }), []);
  useEffect(() => {
    if (!notice) return;
    const timeoutId = window.setTimeout(() => setNotice(null), NOTICE_DURATION_MS[notice.tone]);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);
  return { notice, notify, dismiss: () => setNotice(null) };
}

function NoticeToast({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-5 z-[140] !mt-0 flex justify-center px-4">
      <div
        role={notice.tone === "danger" ? "alert" : "status"}
        className={cn(
          "pointer-events-auto flex w-full max-w-lg items-start gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-xl",
          notice.tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800",
        )}
      >
        <p className="flex-1">{notice.message}</p>
        <button type="button" aria-label="Chiudi notifica" className="opacity-70 hover:opacity-100" onClick={onDismiss}><CloseIcon className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

function useOpenPanel(rows: UserRow[]) {
  const [panel, setPanel] = useState<OpenPanel>(null);
  const selected = panel?.kind === "edit" ? rows.find(({ user }) => user.id === panel.userId) ?? null : null;
  const openUser = useCallback((userId: number, tab: EditTab = "profile") => setPanel({ kind: "edit", userId, tab }), []);
  const selectedName = selected?.username;
  function openModules(userId: number) {
    openUser(userId, "modules");
  }
  useEffect(() => {
    if (!selectedName) return;
    recordPresenceAction(`Modifica utente GAIA: ${selectedName}`);
    return clearPresenceAction;
  }, [selectedName]);
  return { panel, selected, openUser, openModules, openCreate: () => setPanel({ kind: "create" }), close: () => setPanel(null) };
}

export default function GaiaUsersPage() {
  const { notice, notify, dismiss } = useNotice();
  const { currentUser, users, sections, presence, loading, reload } = useUsersDirectory(notify);
  const [filters, setFilters] = useState(emptyFilters);
  const deferredFilters = useDeferredValue(filters);
  const rows = useMemo(() => buildRows(users, presence), [users, presence]);
  const matches = useMemo(() => filterRows(rows, deferredFilters), [rows, deferredFilters]);
  const { panel, selected, openUser, openModules, openCreate, close } = useOpenPanel(rows);
  const modules = delegableModules(moduleOptions, currentUser);
  const shared = { currentUser, modules, reload, notify, onClose: close };
  useRequestedItem("userId", users, openUser);

  return (
    <ProtectedPage
      title="Utenti GAIA"
      description="Account, ruoli e moduli abilitati."
      breadcrumb="Amministrazione"
      hideContentHeader
      requiredModule={userManagementAccess(currentUser).requiredModule}
      requiredRoles={["admin", "super_admin", "ced"]}
    >
      {notice ? <NoticeToast notice={notice} onDismiss={dismiss} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="page-heading">Utenti GAIA</h2>
          <p className="mt-1 text-sm text-gray-500">Cerca un utente e aprilo per cambiare ruolo, moduli e accesso.</p>
        </div>
        <button className="btn-primary" type="button" disabled={loading} onClick={openCreate}>Nuovo utente</button>
      </div>
      <UsersDirectory
        rows={rows}
        matches={matches}
        modules={modules}
        roles={assignableRoles(currentUser)}
        filters={filters}
        loading={loading}
        onChange={setFilters}
        onOpen={openUser}
      />
      {panel?.kind === "create" ? <UserCreateDrawer {...shared} onCreated={openModules} /> : null}
      {panel?.kind === "edit" && selected
        ? <UserEditDrawer key={selected.user.id} {...shared} row={selected} initialTab={panel.tab} sections={sections} />
        : null}
    </ProtectedPage>
  );
}
