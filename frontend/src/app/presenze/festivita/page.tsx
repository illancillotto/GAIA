"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { EmptyState } from "@/components/ui/empty-state";
import { CalendarIcon } from "@/components/ui/icons";
import type { PresenzeHoliday } from "@/types/api";

import { HolidayEditorCard } from "./holiday-editor-card";
import { createHolidayActions, useHolidaysPageState } from "./use-holidays-page";

function formatHolidayScope(item: PresenzeHoliday): string {
  return item.company_code?.trim() ? `Azienda ${item.company_code}` : "Globale";
}

function holidayKindLabel(value: PresenzeHoliday["holiday_kind"]): string {
  if (value === "suppressed") return "Festivita soppressa";
  if (value === "working_override") return "Override lavorativo";
  return "Festivita ordinaria";
}

function holidayCardClassName(baseClassName: string, isEditing: boolean): string {
  return isEditing ? `${baseClassName} ring-2 ring-[#1D4E35] ring-offset-2` : baseClassName;
}

function holidayEntryMeta(item: PresenzeHoliday, suffix?: string): string {
  const base = `${formatHolidayScope(item)} · ${holidayKindLabel(item.holiday_kind)}`;
  return suffix ? `${base} · ${suffix}` : base;
}

function HolidayEntryCard(props: {
  item: PresenzeHoliday;
  cardClassName: string;
  metaClassName: string;
  metaSuffix?: string;
  isEditing: boolean;
  deleteBusy: boolean;
  onEdit: (item: PresenzeHoliday) => void;
  onDelete: (holidayId: number) => void;
}) {
  return (
    <div
      className={`rounded-2xl border px-4 py-3 ${holidayCardClassName(props.cardClassName, props.isEditing)}`}
      data-editing={props.isEditing ? "true" : undefined}
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="font-medium text-gray-900">
            {props.item.holiday_date} · {props.item.label}
          </p>
          <p className={props.metaClassName}>{holidayEntryMeta(props.item, props.metaSuffix)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" type="button" onClick={() => props.onEdit(props.item)}>
            {props.isEditing ? "In modifica" : "Modifica"}
          </button>
          <button
            className="rounded-2xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50"
            type="button"
            disabled={props.deleteBusy}
            onClick={() => props.onDelete(props.item.id)}
          >
            {props.deleteBusy ? "Eliminazione..." : "Elimina"}
          </button>
        </div>
      </div>
    </div>
  );
}

function HolidayKindColumn(props: {
  title: string;
  copy: string;
  loadingLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  items: PresenzeHoliday[];
  cardClassName: string;
  metaClassName: string;
  metaSuffix?: string;
  editingId: number | null;
  busyDeleteId: number | null;
  loading: boolean;
  onEdit: (item: PresenzeHoliday) => void;
  onDelete: (holidayId: number) => void;
}) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">{props.title}</p>
        <p className="section-copy">{props.copy}</p>
      </div>
      {props.loading ? (
        <p className="text-sm text-gray-500">{props.loadingLabel}</p>
      ) : props.items.length === 0 ? (
        <EmptyState icon={CalendarIcon} title={props.emptyTitle} description={props.emptyDescription} />
      ) : (
        <div className="space-y-3">
          {props.items.map((item) => (
            <HolidayEntryCard
              key={item.id}
              item={item}
              cardClassName={props.cardClassName}
              metaClassName={props.metaClassName}
              metaSuffix={props.metaSuffix}
              isEditing={props.editingId === item.id}
              deleteBusy={props.busyDeleteId === item.id}
              onEdit={props.onEdit}
              onDelete={props.onDelete}
            />
          ))}
        </div>
      )}
    </article>
  );
}

function HolidayKindGrid(props: {
  festiveDays: PresenzeHoliday[];
  suppressedDays: PresenzeHoliday[];
  workingOverrideDays: PresenzeHoliday[];
  editingId: number | null;
  busyDeleteId: number | null;
  loading: boolean;
  onEdit: (item: PresenzeHoliday) => void;
  onDelete: (holidayId: number) => void;
}) {
  return (
      <div className="grid gap-6 xl:grid-cols-3">
        <HolidayKindColumn
          title="Giornate festive"
          copy="Date considerate non lavorative per calcolo e classificazione giornaliere."
          loadingLabel="Caricamento festivita..."
          emptyTitle="Nessuna festivita configurata"
          emptyDescription="Esegui il bootstrap dell'anno oppure inserisci una nuova giornata festiva."
          items={props.festiveDays}
          cardClassName="border-gray-100 bg-gray-50"
          metaClassName="text-xs text-gray-500"
          editingId={props.editingId}
          busyDeleteId={props.busyDeleteId}
          loading={props.loading}
          onEdit={props.onEdit}
          onDelete={props.onDelete}
        />
        <HolidayKindColumn
          title="Festivita soppresse"
          copy="Giornate che restano lavorative ma maturano diritto al recupero."
          loadingLabel="Caricamento eccezioni..."
          emptyTitle="Nessuna festivita soppressa"
          emptyDescription="Aggiungi qui le festivita che restano lavorative ma danno diritto a un giorno di recupero."
          items={props.suppressedDays}
          cardClassName="border-amber-100 bg-amber-50/70"
          metaClassName="text-xs text-amber-700"
          metaSuffix="diritto a recupero"
          editingId={props.editingId}
          busyDeleteId={props.busyDeleteId}
          loading={props.loading}
          onEdit={props.onEdit}
          onDelete={props.onDelete}
        />
        <HolidayKindColumn
          title="Override lavorativi"
          copy="Date che non devono essere trattate come festive, senza semantica di festivita soppressa."
          loadingLabel="Caricamento override..."
          emptyTitle="Nessun override lavorativo"
          emptyDescription="Usa questa categoria solo per eccezioni lavorative che non devono generare straordinario festivo o recupero da festivita soppressa."
          items={props.workingOverrideDays}
          cardClassName="border-slate-200 bg-slate-50"
          metaClassName="text-xs text-slate-600"
          editingId={props.editingId}
          busyDeleteId={props.busyDeleteId}
          loading={props.loading}
          onEdit={props.onEdit}
          onDelete={props.onDelete}
        />
      </div>
  );
}

export default function PresenzeFestivitaPage() {
  const state = useHolidaysPageState();
  const actions = createHolidayActions(state);

  const isEditing = state.editingId != null;

  return (
    <ProtectedPage
      title="Festivita giornaliere"
      description="Configura giornate festive e festivita soppresse o lavorative per la lettura cartellini e l'export."
      breadcrumb="Giornaliere"
      requiredModule="presenze"
    >
      <div className="space-y-6">
        {state.error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</div> : null}
        {state.success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{state.success}</div> : null}

        <HolidayEditorCard
          formCardRef={state.formCardRef}
          dateInputRef={state.dateInputRef}
          year={state.year}
          setYear={state.setYear}
          bootstrapping={state.bootstrapping}
          onBootstrap={actions.handleBootstrap}
          form={state.form}
          setForm={state.setForm}
          saving={state.saving}
          isEditing={isEditing}
          onSubmit={actions.handleSubmit}
          onCancel={state.resetForm}
        />

        <HolidayKindGrid
          festiveDays={state.festiveDays}
          suppressedDays={state.suppressedDays}
          workingOverrideDays={state.workingOverrideDays}
          editingId={state.editingId}
          busyDeleteId={state.busyDeleteId}
          loading={state.loading}
          onEdit={state.startEdit}
          onDelete={actions.handleDelete}
        />
      </div>
    </ProtectedPage>
  );
}
