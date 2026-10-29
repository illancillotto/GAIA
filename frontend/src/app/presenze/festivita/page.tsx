"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { EmptyState } from "@/components/ui/empty-state";
import { CalendarIcon } from "@/components/ui/icons";
import {
  bootstrapPresenzeHolidays,
  createPresenzeHoliday,
  deletePresenzeHoliday,
  listPresenzeHolidays,
  updatePresenzeHoliday,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { PresenzeHoliday } from "@/types/api";

import { HolidayEditorCard, type HolidayFormState } from "./holiday-editor-card";

type HolidayAction<T> = {
  setBusy: (value: T) => void;
  busy: T;
  idle: T;
  invalidMessage: string | null;
  errorFallback: string;
  run: (token: string) => Promise<void>;
};

const EMPTY_FORM: HolidayFormState = {
  holidayDate: "",
  label: "",
  companyCode: "",
  holidayKind: "ordinary",
};

const HOLIDAY_SAVE_SUCCESS: Record<HolidayFormState["holidayKind"], { created: string; updated: string }> = {
  ordinary: { created: "Giornata festiva aggiunta.", updated: "Giornata festiva aggiornata." },
  suppressed: { created: "Festivita soppressa aggiunta.", updated: "Festivita soppressa aggiornata." },
  working_override: { created: "Override lavorativo aggiunto.", updated: "Override lavorativo aggiornato." },
};

function currentYearValue(): string {
  return String(new Date().getFullYear());
}

function normalizeYear(rawValue: string): number {
  const parsed = Number(rawValue);
  return Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : new Date().getFullYear();
}

function formatHolidayScope(item: PresenzeHoliday): string {
  return item.company_code?.trim() ? `Azienda ${item.company_code}` : "Globale";
}

function holidayKindLabel(value: PresenzeHoliday["holiday_kind"]): string {
  if (value === "suppressed") return "Festivita soppressa";
  if (value === "working_override") return "Override lavorativo";
  return "Festivita ordinaria";
}

function holidayFormFromItem(item: PresenzeHoliday): HolidayFormState {
  return {
    holidayDate: item.holiday_date.slice(0, 10),
    label: item.label,
    companyCode: item.company_code ?? "",
    holidayKind: item.holiday_kind,
  };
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

export default function PresenzeFestivitaPage() {
  const formCardRef = useRef<HTMLElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [year, setYear] = useState(currentYearValue());
  const [holidays, setHolidays] = useState<PresenzeHoliday[]>([]);
  const [form, setForm] = useState<HolidayFormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [busyDeleteId, setBusyDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadHolidays = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) return;
    setLoading(true);
    try {
      const items = await listPresenzeHolidays(token, normalizeYear(year));
      setHolidays(items);
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento festivita giornaliere"));
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    void loadHolidays();
  }, [loadHolidays]);

  const festiveDays = useMemo(() => holidays.filter((item) => item.holiday_kind === "ordinary"), [holidays]);
  const suppressedDays = useMemo(() => holidays.filter((item) => item.holiday_kind === "suppressed"), [holidays]);
  const workingOverrideDays = useMemo(
    () => holidays.filter((item) => item.holiday_kind === "working_override"),
    [holidays],
  );

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
  }

  function startEdit(item: PresenzeHoliday) {
    setEditingId(item.id);
    setForm(holidayFormFromItem(item));
    setError(null);
    setSuccess(null);
    formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    dateInputRef.current?.focus();
  }

  async function runHolidayAction<T>(action: HolidayAction<T>) {
    const token = getStoredAccessToken();
    if (!token) return;
    if (action.invalidMessage) {
      setError(action.invalidMessage);
      return;
    }
    action.setBusy(action.busy);
    setError(null);
    setSuccess(null);
    try {
      await action.run(token);
      await loadHolidays();
    } catch (actionError) {
      setError(errorMessageOr(actionError, action.errorFallback));
    } finally {
      action.setBusy(action.idle);
    }
  }

  function handleSubmit() {
    return runHolidayAction({
      setBusy: setSaving,
      busy: true,
      idle: false,
      invalidMessage: form.holidayDate && form.label.trim() ? null : "Compila almeno data ed etichetta.",
      errorFallback: "Errore salvataggio festivita",
      run: async (token) => {
        const payload = {
          holiday_date: form.holidayDate,
          label: form.label.trim(),
          company_code: form.companyCode.trim() || null,
          holiday_kind: form.holidayKind,
        };

        if (editingId == null) {
          await createPresenzeHoliday(token, payload);
          setSuccess(HOLIDAY_SAVE_SUCCESS[form.holidayKind].created);
        } else {
          await updatePresenzeHoliday(token, editingId, payload);
          setSuccess(HOLIDAY_SAVE_SUCCESS[form.holidayKind].updated);
        }

        resetForm();
      },
    });
  }

  function handleBootstrap() {
    return runHolidayAction({
      setBusy: setBootstrapping,
      busy: true,
      idle: false,
      invalidMessage: null,
      errorFallback: "Errore bootstrap festivita",
      run: async (token) => {
        const result = await bootstrapPresenzeHolidays(token, normalizeYear(year));
        setSuccess(`Bootstrap completato: ${result.created} voci inserite o recuperate.`);
      },
    });
  }

  function handleDelete(holidayId: number) {
    return runHolidayAction({
      setBusy: setBusyDeleteId,
      busy: holidayId,
      idle: null,
      invalidMessage: null,
      errorFallback: "Errore eliminazione festivita",
      run: async (token) => {
        await deletePresenzeHoliday(token, holidayId);
        if (editingId === holidayId) {
          resetForm();
        }
        setSuccess("Voce eliminata.");
      },
    });
  }

  const isEditing = editingId != null;

  return (
    <ProtectedPage
      title="Festivita giornaliere"
      description="Configura giornate festive e festivita soppresse o lavorative per la lettura cartellini e l'export."
      breadcrumb="Giornaliere"
      requiredModule="presenze"
    >
      <div className="space-y-6">
        {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}
        {success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div> : null}

        <HolidayEditorCard
          formCardRef={formCardRef}
          dateInputRef={dateInputRef}
          year={year}
          setYear={setYear}
          bootstrapping={bootstrapping}
          onBootstrap={handleBootstrap}
          form={form}
          setForm={setForm}
          saving={saving}
          isEditing={isEditing}
          onSubmit={handleSubmit}
          onCancel={resetForm}
        />

        <div className="grid gap-6 xl:grid-cols-3">
          <HolidayKindColumn
            title="Giornate festive"
            copy="Date considerate non lavorative per calcolo e classificazione giornaliere."
            loadingLabel="Caricamento festivita..."
            emptyTitle="Nessuna festivita configurata"
            emptyDescription="Esegui il bootstrap dell'anno oppure inserisci una nuova giornata festiva."
            items={festiveDays}
            cardClassName="border-gray-100 bg-gray-50"
            metaClassName="text-xs text-gray-500"
            editingId={editingId}
            busyDeleteId={busyDeleteId}
            loading={loading}
            onEdit={startEdit}
            onDelete={handleDelete}
          />
          <HolidayKindColumn
            title="Festivita soppresse"
            copy="Giornate che restano lavorative ma maturano diritto al recupero."
            loadingLabel="Caricamento eccezioni..."
            emptyTitle="Nessuna festivita soppressa"
            emptyDescription="Aggiungi qui le festivita che restano lavorative ma danno diritto a un giorno di recupero."
            items={suppressedDays}
            cardClassName="border-amber-100 bg-amber-50/70"
            metaClassName="text-xs text-amber-700"
            metaSuffix="diritto a recupero"
            editingId={editingId}
            busyDeleteId={busyDeleteId}
            loading={loading}
            onEdit={startEdit}
            onDelete={handleDelete}
          />
          <HolidayKindColumn
            title="Override lavorativi"
            copy="Date che non devono essere trattate come festive, senza semantica di festivita soppressa."
            loadingLabel="Caricamento override..."
            emptyTitle="Nessun override lavorativo"
            emptyDescription="Usa questa categoria solo per eccezioni lavorative che non devono generare straordinario festivo o recupero da festivita soppressa."
            items={workingOverrideDays}
            cardClassName="border-slate-200 bg-slate-50"
            metaClassName="text-xs text-slate-600"
            editingId={editingId}
            busyDeleteId={busyDeleteId}
            loading={loading}
            onEdit={startEdit}
            onDelete={handleDelete}
          />
        </div>
      </div>
    </ProtectedPage>
  );
}
