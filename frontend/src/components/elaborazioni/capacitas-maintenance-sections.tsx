import type { Dispatch, SetStateAction } from "react";

import { formatDateTime } from "@/components/elaborazioni/capacitas-date-format";
import { transitionFractionResolution } from "@/components/elaborazioni/capacitas-fraction-resolution";
import type { FractionResolutionState } from "@/components/elaborazioni/capacitas-fraction-resolution";
import {
  ElaborazioneMiniStat,
  ElaborazioneNoticeCard,
  ElaborazionePanelHeader,
} from "@/components/elaborazioni/module-chrome";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon, ServerIcon } from "@/components/ui/icons";
import {
  isAuthError,
  listCapacitasParticelleAnomalie,
  refetchCapacitasCertificatiEmpty,
  resolveCapacitasParticellaFrazione,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type {
  CapacitasCredential,
  CapacitasFrazioneCandidate,
  CapacitasParticellaAnomalia,
  CapacitasRefetchCertificatiResult,
} from "@/types/api";

type Setter<T> = Dispatch<SetStateAction<T>>;

interface RefetchForm {
  credential_id: string;
  limit: number;
  throttle_ms: number;
}

function CapacitasRefetchFields({
  credentials,
  refetchForm,
  setRefetchForm,
}: {
  credentials: CapacitasCredential[];
  refetchForm: RefetchForm;
  setRefetchForm: Setter<RefetchForm>;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <label className="space-y-2">
        <span className="label-caption">Credenziale</span>
        <select
          className="form-control"
          value={refetchForm.credential_id}
          onChange={(e) => setRefetchForm((f) => ({ ...f, credential_id: e.target.value }))}
        >
          <option value="">Auto-selezione backend</option>
          {credentials.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} · {c.username}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-2">
        <span className="label-caption">Limite certificati</span>
        <input
          className="form-control"
          max={2000}
          min={1}
          type="number"
          value={refetchForm.limit}
          onChange={(e) => setRefetchForm((f) => ({ ...f, limit: Number(e.target.value) }))}
        />
      </label>
      <label className="space-y-2">
        <span className="label-caption">Throttle (ms)</span>
        <input
          className="form-control"
          max={5000}
          min={0}
          type="number"
          value={refetchForm.throttle_ms}
          onChange={(e) => setRefetchForm((f) => ({ ...f, throttle_ms: Number(e.target.value) }))}
        />
      </label>
    </div>
  );
}

async function runRefetchCertificati(
  refetchForm: RefetchForm,
  setRefetchBusy: Setter<boolean>,
  setRefetchError: Setter<string | null>,
  setRefetchResult: Setter<CapacitasRefetchCertificatiResult | null>,
): Promise<void> {
  const token = getStoredAccessToken();
  if (!token) return;
  setRefetchBusy(true);
  setRefetchError(null);
  setRefetchResult(null);
  try {
    const result = await refetchCapacitasCertificatiEmpty(token, {
      credential_id: refetchForm.credential_id ? Number(refetchForm.credential_id) : null,
      limit: refetchForm.limit,
      throttle_ms: refetchForm.throttle_ms,
    });
    setRefetchResult(result);
  } catch (err) {
    if (isAuthError(err)) {
      setRefetchError("Sessione GAIA scaduta. Rientra per riprovare.");
    } else {
      setRefetchError(errorMessageOr(err, "Errore durante il re-fetch."));
    }
  } finally {
    setRefetchBusy(false);
  }
}

interface CapacitasCertificatiSectionProps {
  credentials: CapacitasCredential[];
  refetchForm: RefetchForm;
  setRefetchForm: Setter<RefetchForm>;
  refetchBusy: boolean;
  setRefetchBusy: Setter<boolean>;
  refetchResult: CapacitasRefetchCertificatiResult | null;
  setRefetchResult: Setter<CapacitasRefetchCertificatiResult | null>;
  refetchError: string | null;
  setRefetchError: Setter<string | null>;
}

export function CapacitasCertificatiSection({
  credentials,
  refetchForm,
  setRefetchForm,
  refetchBusy,
  setRefetchBusy,
  refetchResult,
  setRefetchResult,
  refetchError,
  setRefetchError,
}: CapacitasCertificatiSectionProps) {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <ElaborazionePanelHeader
        badge={
          <>
            <DocumentIcon className="h-3.5 w-3.5" />
            Certificati
          </>
        }
        title="Re-fetch certificati senza intestatari"
        description="Rileva i certificati Capacitas salvati con 0 intestatari (bug sessione) e li ri-fetcha in una sessione fresca prima di qualsiasi ricerca terreni."
      />
      <div className="space-y-6 p-6">
        <CapacitasRefetchFields credentials={credentials} refetchForm={refetchForm} setRefetchForm={setRefetchForm} />

        <div className="rounded-[16px] border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <strong>Attenzione:</strong> questa operazione apre una nuova sessione Capacitas e la usa <em>esclusivamente</em> per il re-fetch. Non eseguire sync parallele durante l&apos;operazione.
        </div>

        {refetchError ? (
          <ElaborazioneNoticeCard tone="danger" title="Errore" description={refetchError} />
        ) : null}

        {refetchResult ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <ElaborazioneMiniStat
              eyebrow="Ri-fetchati"
              value={refetchResult.refetched}
              description="Certificati aggiornati con intestatari."
              tone="success"
            />
            <ElaborazioneMiniStat
              eyebrow="Ancora vuoti"
              value={refetchResult.remaining_empty}
              description="Certificati rimasti senza intestatari."
              tone={refetchResult.remaining_empty > 0 ? "warning" : "default"}
            />
          </div>
        ) : null}

        <div className="flex justify-end">
          <button
            className="btn-primary"
            disabled={refetchBusy}
            type="button"
            onClick={() => {
              void runRefetchCertificati(refetchForm, setRefetchBusy, setRefetchError, setRefetchResult);
            }}
          >
            {refetchBusy ? "Re-fetch in corso..." : "Avvia re-fetch"}
          </button>
        </div>
      </div>
    </article>
  );
}

function CapacitasAnomalieTable({
  anomalie,
  setResolveModal,
}: {
  anomalie: CapacitasParticellaAnomalia[];
  setResolveModal: Setter<FractionResolutionState | null>;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100 text-left text-xs text-gray-500">
            <th className="pb-2 pr-4 font-medium">Comune</th>
            <th className="pb-2 pr-4 font-medium">Foglio/Particella</th>
            <th className="pb-2 pr-4 font-medium">Frazioni trovate</th>
            <th className="pb-2 pr-4 font-medium">Ultima sync</th>
            <th className="pb-2 font-medium"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {anomalie.map((row) => (
            <tr key={row.id} className="hover:bg-gray-50">
              <td className="py-2 pr-4 font-medium">{row.nome_comune ?? "—"}</td>
              <td className="py-2 pr-4 font-mono text-xs">
                {row.foglio}/{row.particella}
                {row.subalterno ? `/${row.subalterno}` : ""}
              </td>
              <td className="py-2 pr-4">
                <div className="flex flex-wrap gap-1">
                  {row.candidates.map((c) => (
                    <span
                      key={c.frazione_id}
                      className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-xs font-mono text-amber-800"
                    >
                      {c.frazione_id} ({c.n_rows} righe)
                    </span>
                  ))}
                </div>
              </td>
              <td className="py-2 pr-4 text-xs text-gray-500">
                {formatDateTime(row.capacitas_last_sync_at)}
              </td>
              <td className="py-2">
                <button
                  className="btn-secondary text-xs"
                  type="button"
                  onClick={() =>
                    setResolveModal({
                      particella: row,
                      selectedFrazioneId: row.candidates[0]?.frazione_id ?? "",
                      busy: false,
                      error: null,
                      success: false,
                    })
                  }
                >
                  Risolvi
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface CapacitasAnomalieSectionProps {
  anomalie: CapacitasParticellaAnomalia[];
  setAnomalie: Setter<CapacitasParticellaAnomalia[]>;
  anomalieBusy: boolean;
  setAnomalieBusy: Setter<boolean>;
  anomalieError: string | null;
  setAnomalieError: Setter<string | null>;
  setResolveModal: Setter<FractionResolutionState | null>;
}

export function CapacitasAnomalieSection({
  anomalie,
  setAnomalie,
  anomalieBusy,
  setAnomalieBusy,
  anomalieError,
  setAnomalieError,
  setResolveModal,
}: CapacitasAnomalieSectionProps) {
  return (
    <>
      <ElaborazionePanelHeader
        title="Anomalie — frazioni ambigue"
        description="Particelle per cui Capacitas ha restituito risultati in più frazioni distinte dello stesso comune. È necessaria la scelta manuale della frazione corretta."
      />
      <article className="space-y-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-gray-500">
            {anomalie.length > 0
              ? `${anomalie.length} particella${anomalie.length > 1 ? "e" : ""} con anomalia`
              : "Nessuna anomalia in coda"}
          </p>
          <button
            className="btn-secondary"
            type="button"
            disabled={anomalieBusy}
            onClick={() => {
              void (async () => {
                const token = getStoredAccessToken();
                if (!token) return;
                setAnomalieBusy(true);
                setAnomalieError(null);
                try {
                  const rows = await listCapacitasParticelleAnomalie(token);
                  setAnomalie(rows);
                } catch (err) {
                  setAnomalieError(errorMessageOr(err, "Errore caricamento anomalie"));
                } finally {
                  setAnomalieBusy(false);
                }
              })();
            }}
          >
            {anomalieBusy ? "Caricamento..." : "Aggiorna lista"}
          </button>
        </div>

        {anomalieError ? (
          <ElaborazioneNoticeCard tone="danger" title="Errore" description={anomalieError} />
        ) : null}

        {anomalie.length === 0 ? (
          <EmptyState
            icon={ServerIcon}
            title="Nessuna anomalia"
            description="Clicca Aggiorna lista per controllare."
          />
        ) : (
          <CapacitasAnomalieTable anomalie={anomalie} setResolveModal={setResolveModal} />
        )}
      </article>
    </>
  );
}

async function submitFractionResolution(
  resolveModal: FractionResolutionState,
  setResolveModal: Setter<FractionResolutionState | null>,
  setAnomalie: Setter<CapacitasParticellaAnomalia[]>,
): Promise<void> {
  const token = getStoredAccessToken();
  if (!token) return;
  setResolveModal((prev) => transitionFractionResolution(prev, "started", undefined));
  try {
    const result = await resolveCapacitasParticellaFrazione(
      token,
      resolveModal.particella.id,
      { frazione_id: resolveModal.selectedFrazioneId, fetch_certificati: true },
    );
    if (result.ok) {
      setResolveModal((prev) => transitionFractionResolution(prev, "synchronized", undefined));
      setAnomalie((prev) => prev.filter((a) => a.id !== resolveModal.particella.id));
    } else {
      setResolveModal((prev) => transitionFractionResolution(prev, "unsuccessful", result));
    }
  } catch (err) {
    setResolveModal((prev) => transitionFractionResolution(prev, "rejected", err));
  }
}

export function CapacitasFractionResolveModal({
  resolveModal,
  setResolveModal,
  setAnomalie,
}: {
  resolveModal: FractionResolutionState;
  setResolveModal: Setter<FractionResolutionState | null>;
  setAnomalie: Setter<CapacitasParticellaAnomalia[]>;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <h2 className="mb-1 text-base font-semibold text-gray-900">Risolvi frazione ambigua</h2>
        <p className="mb-4 text-sm text-gray-500">
          {resolveModal.particella.nome_comune} — foglio {resolveModal.particella.foglio}/
          {resolveModal.particella.particella}
        </p>

        <p className="mb-2 text-sm font-medium text-gray-700">Seleziona la frazione corretta:</p>
        <div className="mb-4 space-y-2">
          {resolveModal.particella.candidates.map((c: CapacitasFrazioneCandidate) => (
            <label key={c.frazione_id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3 hover:bg-gray-50">
              <input
                type="radio"
                name="frazione_id"
                value={c.frazione_id}
                checked={resolveModal.selectedFrazioneId === c.frazione_id}
                onChange={() =>
                  setResolveModal((prev) => transitionFractionResolution(prev, "selected", c))
                }
                className="mt-0.5"
              />
              <div>
                <p className="font-mono text-sm font-medium">{c.frazione_id}</p>
                <p className="text-xs text-gray-500">
                  {c.n_rows} righe · CCO: {c.ccos.join(", ") || "—"} · stati: {c.stati.join(", ") || "—"}
                </p>
              </div>
            </label>
          ))}
        </div>

        {resolveModal.error ? (
          <ElaborazioneNoticeCard tone="danger" title="Errore" description={resolveModal.error} />
        ) : null}

        {resolveModal.success ? (
          <ElaborazioneNoticeCard tone="success" title="Sincronizzato" description="La particella è stata sincronizzata con la frazione selezionata." />
        ) : null}

        <div className="mt-4 flex justify-end gap-3">
          <button
            className="btn-secondary"
            type="button"
            disabled={resolveModal.busy}
            onClick={() => setResolveModal(null)}
          >
            Chiudi
          </button>
          {!resolveModal.success ? (
            <button
              className="btn-primary"
              type="button"
              disabled={resolveModal.busy || !resolveModal.selectedFrazioneId}
              onClick={() => {
                void submitFractionResolution(resolveModal, setResolveModal, setAnomalie);
              }}
            >
              {resolveModal.busy ? "Sincronizzazione..." : "Sincronizza"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
