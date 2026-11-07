import type { ReactNode } from "react";

import {
  anomalyBadgeVariant,
  formatHours,
  formatReperibilitaDisplay,
  formatTrasfertaDisplay,
  MONTHS_TO_SCAN,
  type DailyEditForm,
} from "@/components/presenze/anomalie/anomalie-format";
import { WhatsAppReminderAlert } from "@/components/presenze/whatsapp-reminder-alert";
import { Badge } from "@/components/ui/badge";
import { monthLabel } from "@/lib/presenze-anomaly-months";
import type { PresenzeAnomalyListItem, PresenzeCollaborator, PresenzeDailyRecord } from "@/types/api";

import type {
  AnomalieEditorActions,
  AnomalieMonthActions,
  PresenzeAnomalieState,
  PresenzeAnomalieView,
} from "@/app/presenze/anomalie/use-presenze-anomalie";

type EditorTextField = "kmValue" | "trasfertaMinutes" | "overrideStraordinario" | "overrideMpe";
type EditorToggleField = "trasfertaMontano" | "reperibilitaGiornaliera";

type EditorFieldProps = {
  editor: DailyEditForm;
  updateEditor: AnomalieEditorActions["updateEditor"];
};

export function AnomalyCountTile({
  label,
  value,
  valueClassName,
  description,
}: {
  label: string;
  value: number;
  valueClassName: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4">
      <p className="text-xs uppercase tracking-[0.16em] text-gray-400">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${valueClassName}`}>{value}</p>
      <p className="text-xs text-gray-500">{description}</p>
    </div>
  );
}

export function RecordEntryCard({
  entry,
  className,
  labelClassName,
}: {
  entry: Record<string, string>;
  className: string;
  labelClassName: string;
}) {
  return (
    <div className={className}>
      {Object.entries(entry).map(([label, value]) => (
        <p key={label}>
          <span className={labelClassName}>{label}:</span> {value}
        </p>
      ))}
    </div>
  );
}

export function TitledBox({
  className,
  title,
  titleClassName,
  bodyClassName,
  children,
}: {
  className: string;
  title: string;
  titleClassName: string;
  bodyClassName: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <p className={titleClassName}>{title}</p>
      <div className={bodyClassName}>{children}</div>
    </div>
  );
}

function FilterCheckbox({ checked, setChecked, children }: { checked: boolean; setChecked: (value: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
      <input checked={checked} onChange={(event) => setChecked(event.target.checked)} type="checkbox" />
      {children}
    </label>
  );
}

function EditorInput({ editor, updateEditor, field, placeholder }: EditorFieldProps & { field: EditorTextField; placeholder: string }) {
  return (
    <input className="form-control mt-1" value={editor[field]} onChange={(event) => updateEditor({ [field]: event.target.value })} placeholder={placeholder} />
  );
}

function EditorCheckbox({
  editor,
  updateEditor,
  field,
  ariaLabel,
  children,
}: EditorFieldProps & { field: EditorToggleField; ariaLabel: string; children: ReactNode }) {
  return (
    <label className="mt-2 flex items-center gap-2 text-sm font-medium text-gray-700">
      <input
        type="checkbox"
        checked={editor[field]}
        onChange={(event) => updateEditor({ [field]: event.target.checked })}
        aria-label={ariaLabel}
      />
      <span>{children}</span>
    </label>
  );
}

type MonthOverviewProps = Pick<
  PresenzeAnomalieState,
  "autoFallbackFromMonth" | "selectedMonth" | "monthsWithAnomalies" | "isScanningMonths" | "hasScannedMonths"
> &
  Pick<
    PresenzeAnomalieView,
    "otherMonthsWithAnomalies" | "showMonthNavigation" | "totalAnomalyRows" | "totalRequestRows" | "totalSpecialRows"
  > &
  AnomalieMonthActions;

export function PresenzeAnomalieMonthOverview({
  autoFallbackFromMonth,
  selectedMonth,
  monthsWithAnomalies,
  otherMonthsWithAnomalies,
  showMonthNavigation,
  isScanningMonths,
  hasScannedMonths,
  totalAnomalyRows,
  totalRequestRows,
  totalSpecialRows,
  handleScanMonths,
  selectMonth,
}: MonthOverviewProps) {
  return (
    <>
      {showMonthNavigation ? (
        <article className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4">
          {autoFallbackFromMonth ? (
            <p className="text-sm text-amber-950">
              Nessuna anomalia in <span className="font-medium">{monthLabel(autoFallbackFromMonth)}</span>. Visualizzazione di{" "}
              <span className="font-medium">{monthLabel(selectedMonth)}</span>.
            </p>
          ) : null}
          {otherMonthsWithAnomalies.length > 0 || monthsWithAnomalies.some((entry) => entry.month === selectedMonth) ? (
            <div className={autoFallbackFromMonth ? "mt-3" : undefined}>
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-amber-800">Collegamenti rapidi per mese</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {monthsWithAnomalies.map((entry) => (
                  <button
                    key={entry.month}
                    type="button"
                    className={
                      entry.month === selectedMonth
                        ? "rounded-full bg-amber-900 px-3 py-1.5 text-xs font-medium text-white"
                        : "rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100"
                    }
                    onClick={() => selectMonth(entry.month)}
                  >
                    {monthLabel(entry.month)} ({entry.count})
                  </button>
                ))}
              </div>
            </div>
          ) : isScanningMonths ? (
            <p className="text-sm text-amber-900">Ricerca anomalie nei mesi precedenti…</p>
          ) : null}
          {!isScanningMonths && !hasScannedMonths ? (
            <div className="mt-3">
              <button type="button" className="btn-secondary" onClick={() => void handleScanMonths()}>
                Cerca anomalie negli ultimi {MONTHS_TO_SCAN} mesi
              </button>
            </div>
          ) : null}
        </article>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-3">
        <AnomalyCountTile label="Anomalie" value={totalAnomalyRows} valueClassName="text-red-700" description="giornate con alert" />
        <AnomalyCountTile label="Richieste" value={totalRequestRows} valueClassName="text-gray-900" description="giornate con richieste" />
        <AnomalyCountTile label="Giorni speciali" value={totalSpecialRows} valueClassName="text-amber-700" description="festivi / fuori orario" />
      </section>
    </>
  );
}

type FiltersProps = Pick<
  PresenzeAnomalieState,
  | "selectedMonth"
  | "collaborators"
  | "selectedCollaboratorId"
  | "setSelectedCollaboratorId"
  | "search"
  | "setSearch"
  | "onlyAnomalies"
  | "setOnlyAnomalies"
  | "onlyRequests"
  | "setOnlyRequests"
> &
  Pick<AnomalieMonthActions, "selectMonth">;

export function PresenzeAnomalieFilters({
  selectedMonth,
  collaborators,
  selectedCollaboratorId,
  setSelectedCollaboratorId,
  search,
  setSearch,
  onlyAnomalies,
  setOnlyAnomalies,
  onlyRequests,
  setOnlyRequests,
  selectMonth,
}: FiltersProps) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Filtri analisi</p>
        <p className="section-copy">Filtri applicati lato backend: mese, collaboratore, testo, anomalie e richieste.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-4">
        <label className="block text-sm font-medium text-gray-700">
          Mese operativo
          <input className="form-control mt-1" type="month" value={selectedMonth} onChange={(event) => selectMonth(event.target.value)} />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Collaboratore
          <select className="form-control mt-1" value={selectedCollaboratorId} onChange={(event) => setSelectedCollaboratorId(event.target.value)}>
            <option value="">Tutti</option>
            {collaborators.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.employee_code})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700 lg:col-span-2">
          Cerca
          <input className="form-control mt-1" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Es. Permesso, OPESAB, 2026-05-16, ferie, anomalia" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <FilterCheckbox checked={onlyAnomalies} setChecked={setOnlyAnomalies}>
            Solo anomalie
          </FilterCheckbox>
          <FilterCheckbox checked={onlyRequests} setChecked={setOnlyRequests}>
            Solo richieste
          </FilterCheckbox>
        </div>
      </div>
    </article>
  );
}

export function PresenzeAnomalieRecordHeader({
  selectedRecord,
  selectedRow,
  collaboratorMap,
}: {
  selectedRecord: PresenzeDailyRecord;
  selectedRow: PresenzeAnomalyListItem | null;
  collaboratorMap: Map<string, PresenzeCollaborator>;
}) {
  const hasDetailAnomalies = selectedRecord.detail_anomalies.length > 0 || selectedRecord.detail_error;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="section-title">{selectedRecord.work_date}</p>
          <p className="section-copy">
            {selectedRow?.collaborator_name ?? collaboratorMap.get(selectedRecord.collaborator_id)?.name ?? selectedRecord.collaborator_id} ·{" "}
            {selectedRecord.detail_programmed_schedule ?? selectedRecord.schedule_code ?? "Orario non disponibile"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={anomalyBadgeVariant(hasDetailAnomalies, selectedRecord.special_day)}>
            {selectedRecord.detail_status ?? selectedRecord.stato ?? "n/d"}
          </Badge>
          {selectedRecord.special_day ? <Badge variant="warning">giorno speciale</Badge> : null}
          {selectedRecord.effective_extra_minutes ? <Badge variant="success">extra {formatHours(selectedRecord.effective_extra_minutes)}</Badge> : null}
        </div>
      </div>

      <WhatsAppReminderAlert record={selectedRecord} />

      {hasDetailAnomalies ? (
        <TitledBox className="rounded-2xl border border-red-200 bg-red-50 p-4" title="Anomalie da gestire" titleClassName="section-title text-red-900" bodyClassName="mt-3 space-y-2 text-sm text-red-900">
          {selectedRecord.detail_anomalies.map((anomaly, index) => (
            <RecordEntryCard key={`${selectedRecord.id}-anomaly-${index}`} entry={anomaly} className="rounded-xl border border-red-100 bg-white/70 px-3 py-2" labelClassName="font-medium" />
          ))}
          {selectedRecord.detail_error ? <p>{selectedRecord.detail_error}</p> : null}
        </TitledBox>
      ) : null}
    </>
  );
}

export function PresenzeAnomalieEditor({
  selectedRecord,
  editor,
  updateEditor,
  canEdit,
  isSaving,
  handleSave,
}: EditorFieldProps & {
  selectedRecord: PresenzeDailyRecord;
  canEdit: boolean;
  isSaving: boolean;
  handleSave: AnomalieEditorActions["handleSave"];
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4">
      <div className="mb-3">
        <p className="section-title">Rettifiche operatore</p>
        <p className="section-copy">Modifica i campi necessari per l’operativita: KM carburante, trasferta, straordinario, maggior presenza e nota.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium text-gray-700">
          KM carburante
          <EditorInput editor={editor} updateEditor={updateEditor} field="kmValue" placeholder="Es. 24" />
        </label>
        <div className="block text-sm font-medium text-gray-700">
          Trasferta
          <EditorInput editor={editor} updateEditor={updateEditor} field="trasfertaMinutes" placeholder="HH:MM oppure minuti" />
          <EditorCheckbox editor={editor} updateEditor={updateEditor} field="trasfertaMontano" ariaLabel="Comune montano">
            Comune montano
          </EditorCheckbox>
        </div>
        <label className="block text-sm font-medium text-gray-700">
          Reperibilita giornaliera
          <EditorCheckbox editor={editor} updateEditor={updateEditor} field="reperibilitaGiornaliera" ariaLabel="Reperibilita giornaliera">
            Segna reperibilita per l&apos;intera giornata
          </EditorCheckbox>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Straordinario override
          <EditorInput editor={editor} updateEditor={updateEditor} field="overrideStraordinario" placeholder="HH:MM oppure minuti" />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Maggior presenza override
          <EditorInput editor={editor} updateEditor={updateEditor} field="overrideMpe" placeholder="HH:MM oppure minuti" />
        </label>
        <div className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-3 text-sm text-gray-700">
          <p className="font-medium text-gray-900">Valori letti</p>
          <p className="mt-2">Straordinario: {formatHours(selectedRecord.straordinario_minutes)}</p>
          <p>Maggior presenza: {formatHours(selectedRecord.mpe_minutes)}</p>
          <p>KM registrati: {selectedRecord.km_value ?? "—"}</p>
          <p>Trasferta: {formatTrasfertaDisplay(selectedRecord.trasferta_minutes, selectedRecord.trasferta_montano)}</p>
          <p>
            Reperibilita:{" "}
            {formatReperibilitaDisplay(selectedRecord.reperibilita_unit, selectedRecord.reperibilita_quantity)}
          </p>
        </div>
        <label className="block text-sm font-medium text-gray-700 md:col-span-2">
          Nota operativa
          <textarea className="form-control mt-1 min-h-[110px]" value={editor.manualNote} onChange={(event) => updateEditor({ manualNote: event.target.value })} placeholder="Note per giustificazioni, carburante, straordinari o verifiche da fare." />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn-primary" type="button" onClick={() => void handleSave()} disabled={!canEdit || isSaving}>
          {isSaving ? "Salvataggio..." : "Salva rettifiche"}
        </button>
      </div>
    </div>
  );
}
