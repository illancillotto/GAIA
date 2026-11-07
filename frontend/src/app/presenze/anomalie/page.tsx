"use client";

import Link from "next/link";

import { ProtectedPage } from "@/components/app/protected-page";
import {
  PresenzeAnomalieEditor,
  PresenzeAnomalieFilters,
  PresenzeAnomalieMonthOverview,
  PresenzeAnomalieRecordHeader,
  RecordEntryCard,
  TitledBox,
} from "@/components/presenze/anomalie/anomalie-sections";
import { DataTable } from "@/components/table/data-table";

import {
  createAnomalieEditorActions,
  createAnomalieMonthActions,
  usePresenzeAnomalieColumns,
  usePresenzeAnomalieRowsLoad,
  usePresenzeAnomalieSelection,
  usePresenzeAnomalieSessionLoad,
  usePresenzeAnomalieState,
  usePresenzeAnomalieView,
} from "./use-presenze-anomalie";

export default function PresenzeAnomaliePage() {
  const s = usePresenzeAnomalieState();
  usePresenzeAnomalieSessionLoad(s);
  usePresenzeAnomalieRowsLoad(s);
  const monthActions = createAnomalieMonthActions(s);
  const selection = usePresenzeAnomalieSelection(s);
  const editorActions = createAnomalieEditorActions(s, selection);
  const view = usePresenzeAnomalieView(s);
  const columns = usePresenzeAnomalieColumns();
  const selectedRecord = selection.selectedRecord;

  return (
    <ProtectedPage title="Analisi anomalie giornaliere" description="Giornate con anomalie, richieste o eventi speciali da gestire." breadcrumb="Giornaliere" requiredModule="presenze">
      <div className="space-y-6">
        {s.error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{s.error}</div> : null}
        {s.success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{s.success}</div> : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-500">
            Questa schermata raccoglie le giornate che richiedono una verifica. Per la consultazione mensile a matrice usa{" "}
            <Link className="font-medium text-gray-900 underline" href="/presenze/giornaliere">Giornaliere</Link>.
          </p>
        </div>

        <PresenzeAnomalieMonthOverview {...s} {...view} {...monthActions} />

        <PresenzeAnomalieFilters {...s} {...monthActions} />

        <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          <article className="panel-card">
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <p className="section-title">Giornate da verificare</p>
                <p className="section-copy">Lista light caricata dal backend dedicato alle anomalie.</p>
              </div>
              <div className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">
                {s.isLoadingRows ? "Caricamento..." : `${s.records.length} righe`}
              </div>
            </div>
            <DataTable data={s.records} columns={columns} initialPageSize={20} onRowClick={(row) => s.setSelectedRecordId(row.id)} />
          </article>

          <article className="panel-card">
            {selectedRecord && s.editor ? (
              <div className="space-y-5">
                <PresenzeAnomalieRecordHeader selectedRecord={selectedRecord} selectedRow={selection.selectedRow} collaboratorMap={selection.collaboratorMap} />

                <PresenzeAnomalieEditor selectedRecord={selectedRecord} editor={s.editor} canEdit={view.canEdit} isSaving={s.isSaving} {...editorActions} />

                <TitledBox className="rounded-2xl border border-gray-100 bg-gray-50 p-4" title="Richieste e timbrature" titleClassName="section-title" bodyClassName="mt-3 space-y-3 text-sm text-gray-700">
                  {selectedRecord.punches.length > 0 ? (
                    <div className="rounded-xl border border-white bg-white px-3 py-2">
                      {selectedRecord.punches.map((punch) => (
                        <p key={punch.id}>
                          Timbratura {punch.sequence}: <span className="font-medium text-gray-900">{punch.entry_time ?? "—"} / {punch.exit_time ?? "—"}</span>
                        </p>
                      ))}
                    </div>
                  ) : s.isLoadingRecordDetail ? (
                    <p className="text-sm text-gray-500">Caricamento timbrature…</p>
                  ) : null}
                  {selectedRecord.detail_requests.length > 0 ? (
                    selectedRecord.detail_requests.map((request, index) => (
                      <RecordEntryCard key={`${selectedRecord.id}-request-${index}`} entry={request} className="rounded-xl border border-white bg-white px-3 py-2" labelClassName="font-medium text-gray-900" />
                    ))
                  ) : (
                    <p className="text-sm text-gray-500">Nessuna richiesta registrata.</p>
                  )}
                </TitledBox>

                <div className="flex flex-wrap gap-3">
                  <Link className="btn-secondary" href={`/presenze/collaboratori/${selectedRecord.collaborator_id}`}>
                    Apri dettaglio collaboratore
                  </Link>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 px-6 py-10 text-center text-sm text-gray-500">
                {s.isLoadingRows ? "Caricamento anomalie..." : "Seleziona una giornata per aprire il pannello operativo."}
              </div>
            )}
          </article>
        </section>
      </div>
    </ProtectedPage>
  );
}
