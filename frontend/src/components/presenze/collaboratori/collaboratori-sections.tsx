import Link from "next/link";
import type { ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import { DataTable } from "@/components/table/data-table";
import { Badge } from "@/components/ui/badge";
import type { PresenzeCollaborator } from "@/types/api";

import {
  contractBadgeVariant,
  formatContractSummary,
  payloadFromContractWizardSelection,
  type CollaboratorRow,
  type ContractWizardSelection,
} from "./collaboratori-format";
import type { CollaboratorDetailActions, ContractWizardActions } from "./collaboratori-actions";
import type { CollaboratorFilteredRows, CollaboratorPanelsView, PresenzeCollaboratoriState } from "./use-presenze-collaboratori";

type CollaboratorsListSectionProps = Pick<
  PresenzeCollaboratoriState,
  "search" | "setSearch" | "mappedOnly" | "setMappedOnly" | "operaiGroupFilter" | "setOperaiGroupFilter" | "setContractWizardOpen"
> &
  Pick<CollaboratorFilteredRows, "filteredRows"> &
  Pick<CollaboratorPanelsView, "collaboratorsNeedingContractReview"> &
  Pick<CollaboratorDetailActions, "openDetailModal"> & {
    columns: ColumnDef<CollaboratorRow>[];
  };

export function CollaboratorsListSection({
  search,
  setSearch,
  mappedOnly,
  setMappedOnly,
  operaiGroupFilter,
  setOperaiGroupFilter,
  setContractWizardOpen,
  filteredRows,
  collaboratorsNeedingContractReview,
  openDetailModal,
  columns,
}: CollaboratorsListSectionProps) {
  return (
    <>
      <article className="panel-card">
        <div className="mb-4">
          <p className="section-title">Filtri collaboratori</p>
          <p className="section-copy">Ricerca per matricola, nome o contratto e gestisci mapping e profili anagrafici Presenze.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block text-sm font-medium text-gray-700">
            Cerca
            <input className="form-control mt-1" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Es. NIEDDU, 1854, Oristano" />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Stato mapping
            <select className="form-control mt-1" value={mappedOnly} onChange={(event) => setMappedOnly(event.target.value as "all" | "mapped" | "unmapped")}>
              <option value="all">Tutti</option>
              <option value="mapped">Solo mappati</option>
              <option value="unmapped">Solo da mappare</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Gruppo operai
            <select className="form-control mt-1" value={operaiGroupFilter} onChange={(event) => setOperaiGroupFilter(event.target.value as typeof operaiGroupFilter)}>
              <option value="all">Tutti</option>
              <option value="agrario">Agrario</option>
              <option value="catasto_magazzino">Catasto / magazzino</option>
              <option value="unset">Non impostato</option>
            </select>
          </label>
        </div>
      </article>

      <article className="panel-card">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
          <p className="section-title">Elenco collaboratori</p>
          <p className="section-copy">Vista estesa di anagrafica, mapping, suggerimento automatico e volume giornaliere del mese. Apri il dettaglio per KM, straordinari e cartellino completo.</p>
          </div>
          <button className="btn-primary shrink-0 self-start" type="button" onClick={() => setContractWizardOpen(true)}>
            Wizard contratti{collaboratorsNeedingContractReview.length > 0 ? ` (${collaboratorsNeedingContractReview.length})` : ""}
          </button>
        </div>
        <DataTable
          data={filteredRows}
          columns={columns}
          initialPageSize={20}
          onRowClick={(row) => openDetailModal(row)}
        />
      </article>
    </>
  );
}

type CollaboratorModalFrameProps = {
  onBackdropClick: () => void;
  maxWidthClassName: string;
  title: string;
  subtitleClassName: string;
  subtitle: ReactNode;
  actions: ReactNode;
  bodyClassName: string;
  children: ReactNode;
};

// Cornice comune ai due modali (wizard contratti e dettaglio collaboratore): stesso overlay, pannello e intestazione.
function CollaboratorModalFrame({
  onBackdropClick,
  maxWidthClassName,
  title,
  subtitleClassName,
  subtitle,
  actions,
  bodyClassName,
  children,
}: CollaboratorModalFrameProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6"
      onClick={onBackdropClick}
    >
      <div
        className={`flex h-[90vh] w-full ${maxWidthClassName} flex-col overflow-hidden rounded-2xl bg-white shadow-2xl`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-6 py-4">
          <div className="min-w-0">
            <p className="section-title">{title}</p>
            <p className={subtitleClassName}>{subtitle}</p>
          </div>
          <div className="flex items-center gap-3">{actions}</div>
        </div>
        <div className={bodyClassName}>{children}</div>
      </div>
    </div>
  );
}

type ContractWizardRowProps = Pick<PresenzeCollaboratoriState, "contractSelections" | "setContractSelections"> & {
  collaborator: PresenzeCollaborator;
};

function ContractWizardRow({ collaborator, contractSelections, setContractSelections }: ContractWizardRowProps) {
  const preview = payloadFromContractWizardSelection(contractSelections[collaborator.id]!, collaborator);
  return (
    <div className="grid gap-3 rounded-2xl border border-gray-100 bg-white px-4 py-4 lg:grid-cols-[1.2fr_220px_220px_220px] lg:items-center">
      <div>
        <p className="font-medium text-gray-900">{collaborator.name}</p>
        <p className="text-xs text-gray-500">
          Matricola {collaborator.employee_code} · Codice giornaliere {collaborator.kint ?? collaborator.kkint ?? "—"}
        </p>
        <p className="mt-1 text-xs text-amber-700">
          Attuale: {formatContractSummary(collaborator.contract_kind, collaborator.operai_group)} · standard{" "}
          {collaborator.standard_daily_minutes != null ? `${collaborator.standard_daily_minutes} min` : "non impostato"}
        </p>
      </div>
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Scelta wizard</p>
        <select
          className="form-control mt-1"
          aria-label={`Contratto ${collaborator.name}`}
          value={contractSelections[collaborator.id]!}
          onChange={(event) =>
            setContractSelections((current) => ({
              ...current,
              [collaborator.id]: event.target.value as ContractWizardSelection,
            }))
          }
        >
          <option value="unset">Non impostato</option>
          <option value="operaio_agrario">Operaio agrario</option>
          <option value="operaio_catasto_magazzino">Operaio catasto / magazzino</option>
          <option value="impiegato">Impiegato</option>
          <option value="quadro">Quadro</option>
          <option value="altro">Altro</option>
        </select>
      </div>
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Esito</p>
        <div className="mt-1">
          <Badge variant={contractBadgeVariant(preview.contract_kind, preview.operai_group)}>
            {formatContractSummary(preview.contract_kind, preview.operai_group)}
          </Badge>
        </div>
      </div>
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Standard</p>
        <p className="mt-2 text-sm font-medium text-gray-900">
          {preview.standard_daily_minutes != null ? `${preview.standard_daily_minutes} min` : "Non impostato"}
        </p>
      </div>
    </div>
  );
}

type ContractWizardModalProps = Pick<
  PresenzeCollaboratoriState,
  "contractWizardSaving" | "setContractWizardOpen" | "contractSelections" | "setContractSelections"
> &
  Pick<CollaboratorPanelsView, "collaboratorsNeedingContractReview"> &
  ContractWizardActions;

export function ContractWizardModal({
  contractWizardSaving,
  setContractWizardOpen,
  contractSelections,
  setContractSelections,
  collaboratorsNeedingContractReview,
  handleSaveContractWizard,
}: ContractWizardModalProps) {
  return (
    <CollaboratorModalFrame
      onBackdropClick={() => !contractWizardSaving && setContractWizardOpen(false)}
      maxWidthClassName="max-w-6xl"
      title="Wizard profili contrattuali"
      subtitleClassName="mt-1 text-sm text-gray-500"
      subtitle="Completa rapidamente il contratto dei collaboratori. Per gli operai e obbligatorio distinguere agrario da catasto / magazzino."
      actions={
        <>
          <button className="btn-secondary" type="button" onClick={() => setContractWizardOpen(false)} disabled={contractWizardSaving}>
            Chiudi
          </button>
          <button className="btn-primary" type="button" onClick={() => void handleSaveContractWizard()} disabled={contractWizardSaving}>
            {contractWizardSaving ? "Salvataggio..." : "Salva profili"}
          </button>
        </>
      }
      bodyClassName="min-h-0 flex-1 overflow-y-auto bg-[#f7faf7] p-4"
    >
      {collaboratorsNeedingContractReview.length === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Tutti i collaboratori hanno gia un profilo contrattuale coerente.
        </div>
      ) : (
        <div className="space-y-3">
          {collaboratorsNeedingContractReview.map((collaborator) => (
            <ContractWizardRow key={collaborator.id} collaborator={collaborator} contractSelections={contractSelections} setContractSelections={setContractSelections} />
          ))}
        </div>
      )}
    </CollaboratorModalFrame>
  );
}

type CollaboratorDetailModalProps = Pick<PresenzeCollaboratoriState, "refreshingList"> &
  Pick<CollaboratorDetailActions, "closeDetailModal"> & {
    selectedCollaborator: CollaboratorRow;
  };

export function CollaboratorDetailModal({ selectedCollaborator, refreshingList, closeDetailModal }: CollaboratorDetailModalProps) {
  return (
    <CollaboratorModalFrame
      onBackdropClick={() => void closeDetailModal()}
      maxWidthClassName="max-w-7xl"
      title="Dettaglio collaboratore"
      subtitleClassName="mt-1 truncate text-sm text-gray-500"
      subtitle={
        <>
          {selectedCollaborator.name} · Matricola {selectedCollaborator.employeeCode} · {selectedCollaborator.contractSummary}
        </>
      }
      actions={
        <>
          <Link className="btn-secondary" href={`/presenze/collaboratori/${selectedCollaborator.id}`} target="_blank">
            Apri pagina completa
          </Link>
          <button className="btn-secondary" type="button" onClick={() => void closeDetailModal()} disabled={refreshingList}>
            {refreshingList ? "Aggiornamento..." : "Chiudi"}
          </button>
        </>
      }
      bodyClassName="min-h-0 flex-1 bg-[#f7faf7] p-4"
    >
      <iframe
        className="h-full w-full rounded-2xl border border-gray-200 bg-white"
        src={`/presenze/collaboratori/${selectedCollaborator.id}?embedded=1`}
        title={`Dettaglio collaboratore ${selectedCollaborator.name}`}
      />
    </CollaboratorModalFrame>
  );
}
