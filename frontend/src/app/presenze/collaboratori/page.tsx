"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import {
  createCollaboratorDetailActions,
  createCollaboratorMappingActions,
  createContractWizardActions,
  createSuggestedMappingActions,
} from "@/components/presenze/collaboratori/collaboratori-actions";
import { usePresenzeCollaboratoriColumns } from "@/components/presenze/collaboratori/collaboratori-columns";
import {
  CollaboratorDetailModal,
  CollaboratorsListSection,
  ContractWizardModal,
} from "@/components/presenze/collaboratori/collaboratori-sections";
import {
  useCollaboratorFilteredRows,
  useCollaboratorMappingSuggestions,
  useCollaboratorPanelsView,
  useCollaboratorRows,
  usePresenzeCollaboratoriListSync,
  usePresenzeCollaboratoriLoad,
  usePresenzeCollaboratoriState,
} from "@/components/presenze/collaboratori/use-presenze-collaboratori";
import { CollaboratorMappingPanel } from "./mapping-panel";
import { PreviousEmploymentsPanel } from "./previous-employments-panel";

export type { CollaboratorRow } from "@/components/presenze/collaboratori/collaboratori-format";

export default function PresenzeCollaboratoriPage() {
  const s = usePresenzeCollaboratoriState();
  const load = usePresenzeCollaboratoriLoad(s);
  usePresenzeCollaboratoriListSync(s, load);
  const suggestions = useCollaboratorMappingSuggestions(s);
  const rows = useCollaboratorRows(s, suggestions);
  const filtered = useCollaboratorFilteredRows(s, rows);
  const view = useCollaboratorPanelsView(s, suggestions, filtered);
  const detailActions = createCollaboratorDetailActions(s, load);
  const mappingActions = createCollaboratorMappingActions(s);
  const suggestedActions = createSuggestedMappingActions(s, filtered);
  const wizardActions = createContractWizardActions(s, view);

  const canEditMapping = s.currentUser?.role === "admin" || s.currentUser?.role === "super_admin";

  const columns = usePresenzeCollaboratoriColumns();

  return (
    <ProtectedPage title="Collaboratori" description="Lista collaboratori importati dalle giornaliere." breadcrumb="Giornaliere" requiredModule="presenze">
      <div className="space-y-6">
        {s.error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{s.error}</div> : null}

        <CollaboratorsListSection {...s} {...filtered} {...view} {...detailActions} columns={columns} />

        {canEditMapping ? (<>
          <PreviousEmploymentsPanel onLinked={load.reloadCollaboratorsPageData} />
          <CollaboratorMappingPanel
            rows={filtered.mappingRows}
            totalRows={filtered.filteredRows.length}
            suggestionCounts={view.mappingSuggestionCounts}
            selectedMappings={s.selectedMappings}
            collaboratorMap={suggestions.collaboratorMap}
            sortedUsersByCollaborator={view.sortedMappingUsersByCollaborator}
            onApplySuggestedMappings={suggestedActions.handleApplySuggestedMappings}
            onMappingChange={mappingActions.handleMappingChange}
            onSaveMapping={mappingActions.handleMap}
            onShowMore={mappingActions.handleShowMoreMappingRows}
          />
        </>) : null}

        {s.contractWizardOpen ? <ContractWizardModal {...s} {...view} {...wizardActions} /> : null}

        {s.selectedCollaborator ? (
          <CollaboratorDetailModal selectedCollaborator={s.selectedCollaborator} refreshingList={s.refreshingList} {...detailActions} />
        ) : null}
      </div>
    </ProtectedPage>
  );
}
