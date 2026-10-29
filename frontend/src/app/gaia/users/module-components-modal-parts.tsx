import type { SectionOverrideValue } from "./section-permissions";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import type { SectionResponse, UserPermissionsAdminView } from "@/types/api";

type ModuleComponentCardProps = {
  canEditSectionOverrides: boolean;
  draftValue: SectionOverrideValue | undefined;
  enabled: boolean;
  hasOverride: boolean;
  resolved: UserPermissionsAdminView["resolved"][number] | undefined;
  saving: boolean;
  section: SectionResponse;
  setSectionDraft: React.Dispatch<React.SetStateAction<Record<number, SectionOverrideValue>>>;
};

export function ModuleComponentCard({
  canEditSectionOverrides,
  draftValue,
  enabled,
  hasOverride,
  resolved,
  saving,
  section,
  setSectionDraft,
}: ModuleComponentCardProps) {
  const currentValue = draftValue ?? "inherit";
  return (
    <div
      className={cn(
        "rounded-2xl border px-4 py-4",
        hasOverride
          ? "border-[#f1d7a8] bg-[#fffaf1]"
          : "border-gray-100 bg-gray-50",
      )}
    >
      <div className="flex flex-col gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-800">{section.label}</p>
          <p className="mt-1 text-xs leading-5 text-gray-500">{section.description || section.key}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {resolved?.is_granted ? (
              <Badge variant="success">Effettiva: concessa</Badge>
            ) : (
              <Badge variant="neutral">Effettiva: non concessa</Badge>
            )}
            {hasOverride ? (
              <Badge variant="warning">Override utente</Badge>
            ) : (
              <Badge variant="info">Ereditata da ruolo</Badge>
            )}
          </div>
        </div>
        <label className="text-xs font-medium uppercase tracking-[0.14em] text-gray-400">
          Permesso
          <select
            className="form-control mt-1"
            value={currentValue}
            disabled={!canEditSectionOverrides || saving || !enabled}
            onChange={(event) =>
              setSectionDraft((current) => ({
                ...current,
                [section.id]: event.target.value as SectionOverrideValue,
              }))
            }
          >
            <option value="inherit">Ereditato</option>
            <option value="grant">Consenti</option>
            <option value="deny">Nega</option>
          </select>
        </label>
      </div>
    </div>
  );
}

type ModuleComponentsFiltersProps = {
  enabled: boolean;
  overrideOnly: boolean;
  searchTerm: string;
  setOverrideOnly: (value: boolean) => void;
  setSearchTerm: (value: string) => void;
  visibleCount: number;
};

export function ModuleComponentsFilters({
  enabled,
  overrideOnly,
  searchTerm,
  setOverrideOnly,
  setSearchTerm,
  visibleCount,
}: ModuleComponentsFiltersProps) {
  return (
    <>
      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <label className="text-xs font-medium uppercase tracking-[0.14em] text-gray-400">
          Cerca componente
          <input
            className="form-control mt-1"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Label, chiave o modulo"
          />
        </label>
        <label className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white px-3 py-3 text-sm font-medium text-gray-700">
          <input
            type="checkbox"
            checked={overrideOnly}
            onChange={(event) => setOverrideOnly(event.target.checked)}
          />
          Mostra solo override
        </label>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-500">
        <Badge variant="neutral">{visibleCount} componenti visibili</Badge>
        {overrideOnly ? <Badge variant="warning">Solo override</Badge> : null}
        {searchTerm.trim() ? <Badge variant="info">Ricerca: {searchTerm.trim()}</Badge> : null}
        {!enabled ? <Badge variant="neutral">Attiva il modulo per rendere effettivi i permessi</Badge> : null}
      </div>
    </>
  );
}
