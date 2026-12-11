"use client";

import { useState } from "react";
import type { RegisterPage } from "@/types/notice-register";
import { registerError } from "./client";
import { downloadImport, type ImportBatch, type ImportRow } from "./import-client";
import { ConfirmImport } from "./import-forms";
import { anomalyLabel, Field, inputClass, Pagination, ReadState, panelClass } from "./presentation";
import { useRegisterResource } from "./use-register-resource";
import { RetryMatches } from "./import-review";
import { ImportRowCard, OUTCOMES } from "./import-row";

function RowFilters({ anomalies, onPage, onChange }: { anomalies?: Record<string, number>; onPage: (page: number) => void; onChange: (query: string) => void }) {
  const [review, setReview] = useState("all");
  const [anomaly, setAnomaly] = useState("");
  function change(nextReview: string, nextAnomaly: string) {
    setReview(nextReview); setAnomaly(nextAnomaly); onPage(1);
    onChange(`review=${nextReview}${nextAnomaly && `&anomaly=${nextAnomaly}`}`);
  }
  return <>
    <Field label="Conflitti e abbinamenti"><select className={inputClass} value={review} onChange={(event) => change(event.target.value, anomaly)}><option value="all">Tutte le righe</option><option value="open">Da decidere</option><option value="resolved">Decise</option></select></Field>
    {anomalies && <Field label="Anomalia"><select className={inputClass} value={anomaly} onChange={(event) => change(review, event.target.value)}><option value="">Tutte</option>{Object.entries(anomalies).map(([key, count]) => <option key={key} value={key}>{anomalyLabel(key)} ({count})</option>)}</select></Field>}
  </>;
}

function ImportRows({ token, batch, canEdit, onSelect, onRefresh }: { token: string; batch: ImportBatch; canEdit: boolean; onSelect: (id: string) => void; onRefresh: () => void }) {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState("review=all");
  const [revision, setRevision] = useState(0);
  const result = useRegisterResource<RegisterPage<ImportRow>>(token, `/importazioni/${batch.id}/righe?page=${page}&page_size=10&${filters}`, revision);
  return <section className="space-y-3"><h3 className="text-lg font-semibold">Righe e anomalie</h3>
    {canEdit && <RetryMatches token={token} batch={batch} onSaved={onRefresh} />}
    <RowFilters anomalies={batch.summary.anomalies} onPage={setPage} onChange={setFilters} />
    <ReadState {...result} />{result.data && <>
      {result.data.items.length === 0 && <p>Nessuna riga per questo filtro.</p>}
      {result.data.items.map((row) => <ImportRowCard key={row.id} token={token} batch={batch} row={row} canEdit={canEdit} onSelect={onSelect} onSaved={() => setRevision(revision + 1)} />)}
      <Pagination page={page} total={result.data.total} pageSize={10} onPage={setPage} />
    </>}
  </section>;
}

function BatchCounts({ summary }: Pick<ImportBatch, "summary">) {
  return <ul className="flex flex-wrap gap-3 text-sm">
    {Object.entries(summary.outcomes).map(([key, count]) => <li key={key}>{OUTCOMES[key]}: {count}</li>)}
    {Object.entries(summary.ignored_reasons ?? {}).map(([key, count]) => <li key={key}>Escluse, {anomalyLabel(key).toLowerCase()}: {count}</li>)}
  </ul>;
}

function BatchContent({ token, batch, canEdit, onRefresh, onSelect }: { token: string; batch: ImportBatch; canEdit: boolean; onRefresh: () => void; onSelect: (id: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  async function download() {
    setError(null);
    try { await downloadImport(token, batch); }
    catch (err) { setError(registerError(err)); }
  }
  return <div className="space-y-5">
    <h3 className="break-all text-xl font-semibold">{batch.filename}</h3>
    <p className="text-sm">{batch.status === "confirmed" ? "Importazione confermata" : "Anteprima: registro non modificato"} | Righe: {batch.summary.rows} | Righe non operative escluse: {batch.summary.ignored_non_operational}</p>
    <BatchCounts summary={batch.summary} />
    <p className="break-all text-xs text-gray-600">SHA-256: {batch.digest} | Parser: {batch.parser_version}</p>
    <p className="text-sm">Preparato da utente {batch.actor_id} | {batch.created_at}</p>
    {batch.confirmed_by !== null && <p className="text-sm">Confermato da utente {batch.confirmed_by} | {batch.confirmed_at} | {batch.reason}</p>}
    <button className="btn-secondary" onClick={download}>Scarica originale conservato</button>
    {error && <p role="alert" className="text-rose-800">{error}</p>}
    {canEdit && batch.status === "preview" && <ConfirmImport token={token} batch={batch} onSaved={onRefresh} />}
    <p className="text-xs text-gray-600">I conteggi descrivono l&apos;esito originale dell&apos;importazione. Usa il filtro per vedere solo le righe ancora da decidere.</p>
    <ImportRows key={`${batch.id}:${batch.status}`} token={token} batch={batch} canEdit={canEdit} onSelect={onSelect} onRefresh={onRefresh} />
  </div>;
}

export function ImportDetail({ token, batchId, canEdit, onSelect }: { token: string; batchId: string; canEdit: boolean; onSelect: (id: string) => void }) {
  const [revision, setRevision] = useState(0);
  const result = useRegisterResource<ImportBatch>(token, `/importazioni/${batchId}`, revision);
  return <section className={panelClass}>
    <button className="btn-secondary mb-4" onClick={() => setRevision(revision + 1)}>Ricarica importazione</button>
    <ReadState {...result} />{result.data && <BatchContent key={`${batchId}:${revision}`} token={token} batch={result.data} canEdit={canEdit} onSelect={onSelect} onRefresh={() => setRevision(revision + 1)} />}
  </section>;
}
