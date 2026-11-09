"use client";

import type { ReactNode } from "react";

import type { createNetworkDeviceActions, NetworkDeviceFormState } from "@/components/network/use-network-device-modal-form";

function assigneeOptionClassName(isSelected: boolean) {
  return `flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
    isSelected
      ? "border-emerald-200 bg-emerald-50/70"
      : "border-gray-200 bg-white hover:border-[#b9d2c1] hover:bg-[#f7faf6]"
  }`;
}

function resolveAssigneeSearchResults(form: NetworkDeviceFormState, normalizedAssignedUserSearch: string) {
  const sortedUsers = [...form.applicationUsers].sort((left, right) => {
    const leftLabel = (left.full_name || left.username).toLowerCase();
    const rightLabel = (right.full_name || right.username).toLowerCase();
    return leftLabel.localeCompare(rightLabel, "it");
  });
  return normalizedAssignedUserSearch.length >= 3
    ? sortedUsers.filter((user) => {
        const label = `${user.full_name || ""} ${user.username || ""}`.toLowerCase();
        return label.includes(normalizedAssignedUserSearch);
      })
    : sortedUsers;
}

function resolveCurrentAssignedUserLabel(form: NetworkDeviceFormState) {
  // Con assignedUserId vuoto nessun id numerico coincide con "": la ricerca restituisce undefined, letto solo via `?.`.
  const selectedDetentore = form.applicationUsers.find((user) => String(user.id) === form.assignedUserId);
  return (
    selectedDetentore?.full_name ||
    selectedDetentore?.username ||
    form.selectedDevice?.assigned_user?.full_name ||
    form.selectedDevice?.assigned_user?.username
  );
}

function NetworkDeviceAssigneePicker({ form }: { form: NetworkDeviceFormState }) {
  const normalizedAssignedUserSearch = form.assignedUserSearch.trim().toLowerCase();
  const filteredUsers = resolveAssigneeSearchResults(form, normalizedAssignedUserSearch);
  const currentAssignedUserLabel = resolveCurrentAssignedUserLabel(form);

  return (
    <label className="block text-sm font-medium text-gray-700">
      Detentore
      <input
        className="form-control mt-1"
        value={form.assignedUserSearch}
        onChange={(event) => form.setAssignedUserSearch(event.target.value)}
        placeholder="Cerca detentore per nome o username"
        disabled={form.lifecycleState === "retired"}
      />
      <div className="mt-2 rounded-2xl border border-gray-200 bg-[#FAFBF8] p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gray-400">Selezione corrente</p>
            <p className="mt-1 text-sm font-medium text-gray-900">{currentAssignedUserLabel || "Nessun utente assegnato"}</p>
          </div>
          <button
            className="rounded-full border border-[#d6e5db] bg-white px-3 py-1 text-xs font-medium text-[#1D4E35] transition hover:bg-[#f3f8f5] disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            onClick={() => {
              form.setAssignedUserId("");
              form.setAssignedUserSearch("");
            }}
            disabled={form.lifecycleState === "retired" || !form.assignedUserId}
          >
            Rimuovi
          </button>
        </div>

        {normalizedAssignedUserSearch.length >= 3 ? (
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
            {filteredUsers.length ? (
              filteredUsers.map((user) => {
                const isSelected = form.assignedUserId === String(user.id);
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      form.setAssignedUserId(String(user.id));
                      form.setAssignedUserSearch(user.full_name || user.username);
                    }}
                    disabled={form.lifecycleState === "retired"}
                    className={assigneeOptionClassName(isSelected)}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">{user.full_name || user.username}</p>
                      <p className="mt-0.5 truncate text-xs text-gray-500">
                        {user.username}
                        {user.is_active ? "" : " · inattivo"}
                      </p>
                    </div>
                    {isSelected ? (
                      <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D4E35]">Selezionato</span>
                    ) : null}
                  </button>
                );
              })
            ) : (
              <p className="text-xs text-gray-500">Nessun detentore corrisponde alla ricerca.</p>
            )}
          </div>
        ) : (
          <p className="mt-3 text-xs text-gray-500">Digita almeno 3 caratteri per vedere i risultati.</p>
        )}
      </div>
      {normalizedAssignedUserSearch.length > 0 && normalizedAssignedUserSearch.length < 3 ? (
        <span className="mt-1 block text-xs text-gray-500">Digita almeno 3 caratteri per filtrare l’elenco.</span>
      ) : null}
      <span className="mt-1 block text-xs text-gray-500">
        Usa `Nessun utente assegnato` quando il PC cambia detentore o è in transizione.
      </span>
    </label>
  );
}

type NetworkDeviceFormPanelProps = {
  form: NetworkDeviceFormState;
  trackingError: string | null;
  actions: ReturnType<typeof createNetworkDeviceActions>;
};

function FormSecondaryAction({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <button className="btn-secondary" type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function NetworkDeviceFormPanel({ form, trackingError, actions }: NetworkDeviceFormPanelProps) {
  return (
    <article className="panel-card min-h-0">
      <div className="mb-4">
        <p className="section-title">Label e note operative</p>
        <p className="section-copy">Riconoscimento rapido e annotazioni contestuali.</p>
      </div>
      {trackingError ? <p className="mb-3 text-sm text-red-600">{trackingError}</p> : null}
      {form.saveError ? <p className="mb-3 text-sm text-red-600">{form.saveError}</p> : null}
      {form.saveMessage ? <p className="mb-3 text-sm text-[#1D4E35]">{form.saveMessage}</p> : null}
      <div className="space-y-4">
        <NetworkDeviceAssigneePicker form={form} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-gray-700">
            Stato apparato
            <select
              className="form-control mt-1"
              value={form.lifecycleState}
              onChange={(event) => form.setLifecycleState(event.target.value as "active" | "retired")}
            >
              <option value="active">Attivo</option>
              <option value="retired">Rotamato</option>
            </select>
          </label>
          <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm text-gray-600">
            {form.lifecycleState === "retired"
              ? "Il device viene sganciato dall'utente e rimosso dal monitoraggio attivo."
              : "Il device resta assegnabile e visibile nel monitoraggio di rete."}
          </div>
        </div>
        <label className="block text-sm font-medium text-gray-700">
          Label locale dispositivo
          <input
            className="form-control mt-1"
            value={form.displayName}
            onChange={(event) => form.setDisplayName(event.target.value)}
            placeholder="Fallback se non esiste un utente associato"
          />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Label dispositivo
          <input
            className="form-control mt-1"
            value={form.assetLabel}
            onChange={(event) => form.setAssetLabel(event.target.value)}
            placeholder="es. PRN-PROT-01"
          />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Note
          <textarea
            className="form-control mt-1 min-h-32"
            value={form.notes}
            onChange={(event) => form.setNotes(event.target.value)}
            placeholder="Annotazioni utili per riconoscere o gestire il dispositivo."
          />
        </label>
        <label className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700">
          <input checked={form.isKnownDevice} onChange={(event) => form.setIsKnownDevice(event.target.checked)} type="checkbox" />
          Dispositivo conosciuto
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <FormSecondaryAction onClick={actions.handleDetachUser} disabled={form.isSaving}>Sgancia utente</FormSecondaryAction>
          <FormSecondaryAction onClick={actions.handleMarkRetired} disabled={form.isSaving}>Segna come rotamato</FormSecondaryAction>
        </div>
        <button className="btn-primary" onClick={() => void actions.handleSave()} type="button" disabled={form.isSaving}>
          {form.isSaving ? "Salvataggio..." : "Salva"}
        </button>
      </div>
    </article>
  );
}
