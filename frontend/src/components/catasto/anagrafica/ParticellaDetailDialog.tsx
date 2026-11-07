"use client";

import type {
  CatAnagraficaMatch,
  CatConsorzioUnit,
  CatParticellaConsorzio,
  CatUtenzaIrrigua,
} from "@/types/catasto";
import { ParticellaGisDialog } from "@/components/catasto/gis/ParticellaGisDialog";
import { UtenzeSubjectQuickViewDialog } from "@/components/utenze/utenze-subject-quick-view-dialog";
import { UtenzaAnnualeRow } from "@/components/catasto/anagrafica/UtenzaAnnualeRow";
import {
  ConsorzioUnitCard,
  DetailPanel,
  InlineAlert,
  ParticellaDetailHeader,
  ParticellaDetailSummary,
  SectionHeading,
} from "@/components/catasto/anagrafica/ParticellaDetailDialogSections";
import {
  createParticellaDetailActions,
  resolveUtenzaCertContext,
  useCapacitasCertificatoOpener,
  useParticellaDetailEffects,
  useParticellaDetailState,
  useUtenzaSubjectCallbacks,
} from "@/components/catasto/anagrafica/useParticellaDetailDialog";

function padCapacitasCode(value: string | number | null | undefined, length: number): string | null {
  if (value == null) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  return normalized.padStart(length, "0");
}

function formatUtenzaPartita(consorzio: CatParticellaConsorzio | null, utenza: CatUtenzaIrrigua): string | null {
  const cco = padCapacitasCode(utenza.cco, 9);
  if (!cco) return null;
  const context = resolveUtenzaCertContext(consorzio, utenza);
  const fra = padCapacitasCode(context.fra ?? utenza.cod_frazione, 2);
  const ccs = padCapacitasCode(context.ccs ?? "00000", 5);
  if (!fra || !ccs) return cco;
  return `${cco}/${fra}/${ccs}`;
}

export function ParticellaDetailDialog({
  open,
  match,
  onClose,
}: {
  open: boolean;
  match: CatAnagraficaMatch | null;
  onClose: () => void;
}) {
  const s = useParticellaDetailState(match);
  useParticellaDetailEffects(s, open, match, onClose);
  const openCapacitasCertificato = useCapacitasCertificatoOpener(s, match);
  const subjectCallbacks = useUtenzaSubjectCallbacks(s);
  const actions = createParticellaDetailActions(s, match);

  if (!open || !match) return null;

  return (
    <div
      className="fixed inset-0 z-[70] overflow-y-auto bg-black/45 px-3 py-5 backdrop-blur-sm xl:px-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Dettaglio ${s.reference}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mx-auto flex max-h-[95vh] w-full max-w-[min(1600px,98vw)] flex-col overflow-hidden rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
        <ParticellaDetailHeader
          reference={s.reference}
          match={match}
          particella={s.particella}
          busy={s.busy}
          syncBusy={s.syncBusy}
          handleSyncParticella={actions.handleSyncParticella}
          onClose={onClose}
        />
        <div className="min-h-0 overflow-y-auto bg-[#f4f7f5] px-6 py-5 xl:px-5">
        <ParticellaDetailSummary
          match={match}
          particella={s.particella}
          syncMessage={s.syncMessage}
          error={s.error}
          busy={s.busy}
          geojson={s.geojson}
          centroid={s.centroid}
          setGisOpen={s.setGisOpen}
        />

        <div className="mt-4 grid gap-3 xl:grid-cols-[0.95fr_2.05fr]">
          <DetailPanel eyebrow="Proprietà" title="Intestatari e possesso" tone="soft">
            <div className="space-y-2 text-sm text-gray-700">
              {(match.intestatari ?? []).length === 0 ? (
                <p className="text-gray-500">Nessun intestatario disponibile nel dataset proprietari oggi collegato.</p>
              ) : (
                <ul className="space-y-2">
                  {match.intestatari.slice(0, 10).map((i) => (
                    <li key={i.id} className="rounded-xl border border-[#e7ece8] bg-white px-3 py-2">
                      <span className="block font-medium text-[#173426]">
                        {(i.denominazione ?? i.ragione_sociale ?? [i.cognome, i.nome].filter(Boolean).join(" ")) || "—"}
                      </span>
                      <span className="mt-1 block text-xs text-gray-500">{i.codice_fiscale ?? "CF non disponibile"}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-gray-500">
                Nota: il “titolo di possesso” puntuale non è ancora esposto come dato strutturato; qui mostriamo gli intestatari rilevati da CF presenti nelle utenze.
              </p>
            </div>
          </DetailPanel>
        </div>

        <div className="mt-4 rounded-2xl border border-[#e7ece8] bg-white p-4 text-sm text-gray-700">
          <SectionHeading
            eyebrow="Catasto consortile"
            title="Unità e occupazioni collegate"
            description="Vista operativa del Consorzio: separa utilizzatore/pagatore annuale dagli intestatari proprietari rilevati in Capacitas."
            busy={s.busy}
            countLabel={`${s.consorzio?.units.length ?? 0} unità`}
          />
          <div className="mt-3 space-y-3">
            {s.busy ? (
              <p className="text-sm text-gray-500">Caricamento…</p>
            ) : !s.consorzio || s.consorzio.units.length === 0 ? (
              <p className="text-sm text-gray-500">Nessun dato consortile disponibile per questa particella.</p>
            ) : (
              s.consorzio.units.map((unit: CatConsorzioUnit) => <ConsorzioUnitCard key={unit.id} unit={unit} />)
            )}
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-[#e7ece8] bg-white p-4 text-sm text-gray-700">
          <SectionHeading
            eyebrow="Utenze annuali"
            title="Utilizzatore / pagatore annualità"
            description="Elenco sintetico delle righe `cat_utenze_irrigue`: soggetto operativo della campagna annuale."
            busy={s.busy}
            countLabel={`${s.utenze.length} righe`}
          />
          <InlineAlert
            message={s.capacitasLinkError}
            className="mt-3 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-800"
          />
          <InlineAlert
            message={s.subjectLookupError}
            className="mt-3 rounded-xl border border-amber-100 bg-amber-50 p-3 text-sm text-amber-800"
          />
          <div className="mt-3 overflow-auto">
            {s.busy ? (
              <p className="text-sm text-gray-500">Caricamento…</p>
            ) : s.utenze.length === 0 ? (
              <p className="text-sm text-gray-500">Nessuna utenza trovata per la particella.</p>
            ) : (
              <table className="w-full min-w-[640px] border-separate border-spacing-y-1">
                <thead>
                  <tr className="text-left text-[10px] font-medium uppercase tracking-widest text-gray-400">
                    <th className="pr-4">Anno</th>
                    <th className="pr-4">CCO</th>
                    <th className="pr-4">CF / soggetto</th>
                    <th className="pr-4">0648 (€)</th>
                    <th className="pr-4">0985 (€)</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {s.utenze.map((u: CatUtenzaIrrigua) => (
                    <UtenzaAnnualeRow
                      key={u.id}
                      utenza={u}
                      partita={formatUtenzaPartita(s.consorzio, u)}
                      subjectBusy={s.subjectLookupBusyId === u.id}
                      copied={s.copiedUtenzaId === u.id}
                      capacitasLinkBusy={s.capacitasLinkBusy}
                      onOpenSubject={subjectCallbacks.openSubjectQuickView}
                      onCopyIdentifier={subjectCallbacks.copyUtenzaIdentifier}
                      onOpenCertificato={openCapacitasCertificato}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        </div>
      </div>

      {s.subjectQuickView ? (
        <UtenzeSubjectQuickViewDialog
          subjectId={s.subjectQuickView.id}
          subjectLabel={s.subjectQuickView.label}
          onClose={() => s.setSubjectQuickView(null)}
        />
      ) : null}

      <ParticellaGisDialog
        open={s.gisOpen}
        match={match}
        geojson={s.geojson}
        centroid={s.centroid}
        onClose={() => s.setGisOpen(false)}
      />
    </div>
  );
}
