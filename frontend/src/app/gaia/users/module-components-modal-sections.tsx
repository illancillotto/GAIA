import { ModuleComponentCard, ModuleComponentsFilters } from "./module-components-modal-parts";
import { buildSectionDraftFromOverrides, type SectionOverrideValue } from "./section-permissions";
import { Badge } from "@/components/ui/badge";
import type { SectionResponse, UserPermissionsAdminView } from "@/types/api";

type ModuleComponentsFrameProps = {
  children: React.ReactNode;
  onClose: () => void;
};

export function ModuleComponentsFrame({ children, onClose }: ModuleComponentsFrameProps) {
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-[#0f1720]/40 px-4 py-8">
      <button aria-label="Chiudi componenti modulo" className="absolute inset-0" type="button" onClick={onClose} />
      <div className="relative z-10 flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-[#dfe7dc] bg-white shadow-[0_32px_80px_rgba(15,23,32,0.22)]">
        {children}
      </div>
    </div>
  );
}

type ModuleComponentsHeaderProps = {
  canEditSectionOverrides: boolean;
  closeButton: React.ReactNode;
  enabled: boolean;
  moduleDescription: string;
  moduleLabel: string;
  overrideOnly: boolean;
  saveButton: React.ReactNode;
  searchTerm: string;
  sectionCount: number;
  setOverrideOnly: (value: boolean) => void;
  setSearchTerm: (value: string) => void;
  showUnsavedChanges: boolean;
  visibleCount: number;
};

export function ModuleComponentsHeader({
  canEditSectionOverrides,
  closeButton,
  enabled,
  moduleDescription,
  moduleLabel,
  overrideOnly,
  saveButton,
  searchTerm,
  sectionCount,
  setOverrideOnly,
  setSearchTerm,
  showUnsavedChanges,
  visibleCount,
}: ModuleComponentsHeaderProps) {
  return (
    <div className="border-b border-[#e7eee5] bg-[linear-gradient(180deg,#f8fbf8,#ffffff)] px-6 py-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Componenti modulo</p>
          <h3 className="mt-1 text-2xl font-semibold text-[#1D4E35]">{moduleLabel}</h3>
          <p className="mt-2 max-w-2xl text-sm text-gray-600">{moduleDescription}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {enabled ? (
            <Badge variant="success">Modulo abilitato</Badge>
          ) : (
            <Badge variant="neutral">Modulo disattivato</Badge>
          )}
          <Badge variant="neutral">{sectionCount} componenti</Badge>
          {showUnsavedChanges ? <Badge variant="warning">Modifiche non salvate</Badge> : null}
          {canEditSectionOverrides ? (
            <Badge variant="warning">Permessi modificabili</Badge>
          ) : (
            <Badge variant="neutral">Sola lettura</Badge>
          )}
          {closeButton}
          {saveButton}
        </div>
      </div>

      <ModuleComponentsFilters
        enabled={enabled}
        overrideOnly={overrideOnly}
        searchTerm={searchTerm}
        setOverrideOnly={setOverrideOnly}
        setSearchTerm={setSearchTerm}
        visibleCount={visibleCount}
      />
    </div>
  );
}

type ModuleComponentsListProps = {
  canEditSectionOverrides: boolean;
  enabled: boolean;
  permissionsLoading: boolean;
  resolvedPermissions: UserPermissionsAdminView["resolved"];
  saving: boolean;
  sectionDraft: Record<number, SectionOverrideValue>;
  sectionOverridesById: Map<number, UserPermissionsAdminView["overrides"][number]>;
  setSectionDraft: React.Dispatch<React.SetStateAction<Record<number, SectionOverrideValue>>>;
  visibleSections: SectionResponse[];
};

export function ModuleComponentsList({
  canEditSectionOverrides,
  enabled,
  permissionsLoading,
  resolvedPermissions,
  saving,
  sectionDraft,
  sectionOverridesById,
  setSectionDraft,
  visibleSections,
}: ModuleComponentsListProps) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      {permissionsLoading ? (
        <p className="text-sm text-gray-500">Caricamento permessi in corso...</p>
      ) : !visibleSections.length ? (
        <div className="rounded-2xl border border-dashed border-[#d9e3d7] bg-[#fbfcfb] px-4 py-5 text-sm text-gray-500">
          Nessun componente visibile con i filtri attivi per questo modulo.
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {visibleSections.map((section) => (
            <ModuleComponentCard
              key={section.id}
              canEditSectionOverrides={canEditSectionOverrides}
              draftValue={sectionDraft[section.id]}
              enabled={enabled}
              hasOverride={sectionOverridesById.has(section.id)}
              resolved={resolvedPermissions.find((item) => item.section_key === section.key)}
              saving={saving}
              section={section}
              setSectionDraft={setSectionDraft}
            />
          ))}
        </div>
      )}
    </div>
  );
}

type ModuleComponentsFooterProps = {
  busy: boolean;
  closeButton: React.ReactNode;
  saveButton: React.ReactNode;
  sectionOverridesById: Map<number, UserPermissionsAdminView["overrides"][number]>;
  setSectionDraft: React.Dispatch<React.SetStateAction<Record<number, SectionOverrideValue>>>;
  showUnsavedChanges: boolean;
};

export function ModuleComponentsFooter({
  busy,
  closeButton,
  saveButton,
  sectionOverridesById,
  setSectionDraft,
  showUnsavedChanges,
}: ModuleComponentsFooterProps) {
  return (
    <div className="border-t border-[#e7eee5] bg-[#fcfdfc] px-6 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-500">
          {showUnsavedChanges
            ? "Ci sono modifiche locali non ancora salvate."
            : "Nessuna modifica locale in sospeso."}
        </p>
        <div className="flex flex-wrap gap-3">
          {closeButton}
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => setSectionDraft(buildSectionDraftFromOverrides(Array.from(sectionOverridesById.values())))}
            type="button"
          >
            Ripristina draft
          </button>
          {saveButton}
        </div>
      </div>
    </div>
  );
}
