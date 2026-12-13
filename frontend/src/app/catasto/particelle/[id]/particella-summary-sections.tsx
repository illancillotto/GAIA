import type { ColumnDef } from "@tanstack/react-table";

import { DataTable } from "@/components/table/data-table";
import { AlertBanner } from "@/components/ui/alert-banner";
import type { CatParticellaConsorzio, CatParticellaDetail } from "@/types/catasto";

import { ParticellaDocumentActions } from "./particella-detail-actions";
import {
  formatDateTime,
  formatHaFromMq,
  formatHectares,
  formatIndice,
  renderResolutionLabel,
} from "./particella-detail-helpers";

type Occupancy = CatParticellaConsorzio["units"][number]["occupancies"][number];
type ConsorzioUnit = CatParticellaConsorzio["units"][number];
type ConsorzioOwner = ConsorzioUnit["intestatari_proprietari"][number];

const capacitasStatusLabels = new Map([
  ["synced", "Sincronizzata"],
  ["ok", "Sincronizzata"],
  ["failed", "Sincronizzazione non riuscita"],
  ["skipped", "Sincronizzazione saltata"],
  ["anomalia", "Anomalia"],
]);

function ParticellaHeader({ item, reference, syncBusy, onSync }: {
  item: CatParticellaDetail;
  reference: string;
  syncBusy: boolean;
  onSync: () => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-gray-900 md:text-3xl">{reference}</h1>
        <p className="mt-1 text-sm text-gray-700">
          <span className="font-semibold">{item.nome_comune ?? item.cod_comune_capacitas}</span> · Distretto {item.num_distretto ?? "—"}
          {item.fuori_distretto ? <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">Fuori distretto</span> : null}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-start gap-2">
        <button type="button" className="btn-secondary min-h-11" disabled={syncBusy} onClick={() => void onSync()}>
          {syncBusy ? "Sincronizzazione…" : "Sincronizza con Capacitas"}
        </button>
        <ParticellaDocumentActions displayedParcelId={item.id} />
      </div>
    </div>
  );
}

function SwappedCapacitasAlert({ item }: { item: CatParticellaDetail }) {
  const swapped = item.swapped_capacitas;
  if (!swapped) return null;
  return (
    <div className="mt-3 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-950">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold">Comune Capacitas/Ruolo diverso dal comune GAIA</p>
          <p className="mt-1 text-orange-900">
            In GAIA la particella risulta su <span className="font-semibold">{item.nome_comune ?? item.codice_catastale ?? "Comune ND"}</span>; nel Ruolo/Capacitas sorgente risulta su{" "}
            <span className="font-semibold">{swapped.source_comune_nome ?? swapped.source_codice_catastale ?? "Comune ND"}</span>.
          </p>
          <p className="mt-1 text-xs text-orange-800">
            Rif. sorgente {swapped.source_foglio ?? "—"}/{swapped.source_particella ?? "—"}{swapped.source_subalterno ? `/${swapped.source_subalterno}` : ""}
            {swapped.anno_tributario_latest ? ` · anno ${swapped.anno_tributario_latest}` : ""} · {swapped.n_righe_ruolo} righe ruolo collegate.
          </p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-orange-700">Arborea/Terralba</span>
      </div>
    </div>
  );
}

function ParcelMetric({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-[#f3f6f3] px-3 py-2.5">
      <dt className="text-xs font-medium text-gray-600">{label}</dt>
      <dd className="mt-0.5 break-words text-base font-semibold tabular-nums text-gray-900">{value}</dd>
      {sub ? <dd className="mt-0.5 text-xs leading-snug text-gray-600">{sub}</dd> : null}
    </div>
  );
}

function ParticellaMetadata({ item }: { item: CatParticellaDetail }) {
  const status = item.capacitas_last_sync_status;
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2 border-t border-stone-200 pt-3 text-xs text-gray-600">
      <div className="flex gap-1.5"><dt>Stato</dt><dd className="font-semibold text-gray-800">{item.is_current ? "Versione corrente" : "Versione storica"}</dd></div>
      <div className="flex gap-1.5"><dt>Valida dal</dt><dd className="font-semibold text-gray-800">{item.valid_from}</dd></div>
      <div className="flex gap-1.5"><dt>Fonte</dt><dd className="font-semibold text-gray-800">{item.source_type}</dd></div>
      <div className="flex gap-1.5"><dt>Anno indice</dt><dd className="font-semibold text-gray-800">{item.indice_irriguo_anno_riferimento ?? "—"}</dd></div>
      <div className="flex flex-wrap gap-x-1.5"><dt>Aggiornamento Capacitas</dt><dd className="font-semibold text-gray-800">{formatDateTime(item.capacitas_last_sync_at)}{status ? ` · ${capacitasStatusLabels.get(status) ?? status}` : ""}</dd></div>
    </dl>
  );
}

function ParticellaMetrics({ item }: { item: CatParticellaDetail }) {
  return (
    <div className="mt-4 space-y-3">
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 2xl:grid-cols-6">
        <ParcelMetric label="Superficie catastale" value={item.superficie_mq ? `${formatHaFromMq(item.superficie_mq)} ha` : "—"} />
        <ParcelMetric label="Superficie grafica" value={item.superficie_grafica_mq ? `${formatHaFromMq(item.superficie_grafica_mq)} ha` : "—"} />
        <ParcelMetric label="Coltura a ruolo" value={item.indice_irriguo_coltura ?? "—"} sub={`Sup. irrigata ${formatHectares(item.indice_irriguo_sup_irrigata_ha)}`} />
        <ParcelMetric label="IB territoriale" value={formatIndice(item.indice_irriguo_moltiplicatore)} sub={item.indice_irriguo_comune_arborea ? "Arborea · lotti Nord/Sud o indice comunale" : "Gruppo del distretto"} />
        <ParcelMetric label="Tariffa finale" value={item.indice_irriguo_finale != null ? `${formatIndice(item.indice_irriguo_finale)} €/ha` : "—"} sub={item.indice_irriguo_gruppo_coltura ?? "Coltura non classificata"} />
        <ParcelMetric label="Costo stimato" value={item.indice_irriguo_importo_stimato != null ? `${formatIndice(item.indice_irriguo_importo_stimato)} €` : "—"} sub={item.indice_irriguo_euro_mc != null ? `${formatIndice(item.indice_irriguo_euro_mc)} €/mc` : "€/mc non applicabile"} />
      </dl>
      <ParticellaMetadata item={item} />
    </div>
  );
}

export function ParticellaSummaryPanel({ item, isLoading, reference, syncBusy, syncMessage, onSync }: {
  item: CatParticellaDetail | null;
  isLoading: boolean;
  reference: string;
  syncBusy: boolean;
  syncMessage: string | null;
  onSync: () => Promise<void>;
}) {
  if (isLoading && !item) return <article className="panel-card"><div className="rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">Caricamento…</div></article>;
  if (!item) return <article className="panel-card"><AlertBanner variant="warning" title="Particella non trovata">Non risultano dati per l’ID richiesto.</AlertBanner></article>;
  return (
    <article className="panel-card border-t-4 border-t-emerald-800">
      <ParticellaHeader item={item} reference={reference} syncBusy={syncBusy || isLoading} onSync={onSync} />
      {syncMessage ? <div role="status" className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">{syncMessage}</div> : null}
      {item.capacitas_last_sync_error ? <div className="mt-3 rounded-xl border border-amber-100 bg-amber-50 p-3 text-sm text-amber-800">{item.capacitas_last_sync_error}</div> : null}
      <SwappedCapacitasAlert item={item} />
      <ParticellaMetrics item={item} />
    </article>
  );
}

function OwnerCard({ owner }: { owner: ConsorzioOwner }) {
  return (
    <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
      <p className="text-sm font-medium text-gray-900">{owner.denominazione ?? "—"}{owner.deceduto ? <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">Deceduto</span> : null}</p>
      <p className="mt-1 text-xs text-gray-500">CF: <span className="font-medium text-gray-700">{owner.codice_fiscale ?? "—"}</span>{" · "}Titolo: <span className="font-medium text-gray-700">{owner.titoli ?? "—"}</span></p>
      <p className="mt-1 text-xs text-gray-500">Nascita: <span className="font-medium text-gray-700">{owner.data_nascita ?? "—"}</span>{owner.luogo_nascita ? ` · ${owner.luogo_nascita}` : ""}</p>
      <p className="mt-1 text-xs text-gray-500">Residenza: <span className="font-medium text-gray-700">{owner.residenza ?? owner.comune_residenza ?? "—"}</span></p>
      {owner.person ? (
        <div className="mt-2 rounded-md border border-emerald-100 bg-emerald-50 px-2 py-1.5">
          <p className="text-xs font-medium text-emerald-800">Anagrafica GAIA corrente</p>
          <p className="mt-1 text-xs text-emerald-700">{owner.person.cognome} {owner.person.nome} · {owner.person.codice_fiscale}</p>
          <p className="mt-1 text-xs text-emerald-700">Residenza corrente: {owner.person.indirizzo ?? owner.person.comune_residenza ?? "—"}</p>
          <p className="mt-1 text-xs text-emerald-700">Storico anagrafica: {owner.person_snapshots.length} snapshot</p>
        </div>
      ) : null}
    </div>
  );
}

function ConsorzioUnitHeader({ unit }: { unit: ConsorzioUnit }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-sm font-semibold text-gray-900">Unità {unit.foglio ?? "—"}/{unit.particella ?? "—"}{unit.subalterno ? `/${unit.subalterno}` : ""}</p>
        <p className="mt-1 text-sm text-gray-600">Comune reale: <span className="font-medium text-gray-800">{unit.comune_label ?? unit.cod_comune_capacitas ?? "—"}</span>{" · "}Comune sorgente Capacitas: <span className="font-medium text-gray-800">{unit.source_comune_resolved_label ?? unit.source_comune_label ?? unit.source_cod_comune_capacitas ?? "—"}</span></p>
      </div>
      <div className="flex flex-wrap gap-2">
        <span className="rounded-full bg-[#eef5f1] px-2.5 py-1 text-xs font-medium text-[#1D4E35]">{renderResolutionLabel(unit.comune_resolution_mode)}</span>
        {unit.source_codice_catastale ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">Belfiore sorgente {unit.source_codice_catastale}</span> : null}
      </div>
    </div>
  );
}

function ConsorzioUnitMetrics({ unit }: { unit: ConsorzioUnit }) {
  return (
    <dl className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
      <ParcelMetric label="Ultimo rilevamento" value={unit.source_last_seen ?? "—"} />
      <ParcelMetric label="Primo rilevamento" value={unit.source_first_seen ?? "—"} />
      <ParcelMetric label="Occupazioni" value={unit.occupancies.length} />
      <ParcelMetric label="Stato unità" value={unit.is_active ? "Attiva" : "Inattiva"} />
    </dl>
  );
}

function ConsorzioOwners({ owners }: { owners: ConsorzioOwner[] }) {
  return (
    <div className="mt-4 rounded-xl border border-white bg-white p-3">
      <div className="flex items-start justify-between gap-4"><h3 className="text-sm font-semibold text-gray-900">Intestatari in Capacitas</h3><p className="text-sm text-gray-600">{owners.length}</p></div>
      {owners.length === 0 ? <p className="mt-3 text-sm text-gray-500">Nessun intestatario strutturato ancora disponibile per questa unità.</p> : <div className="mt-3 space-y-2">{owners.map((owner) => <OwnerCard key={owner.id} owner={owner} />)}</div>}
    </div>
  );
}

function ConsorzioUnitCard({ unit, columns }: { unit: ConsorzioUnit; columns: ColumnDef<Occupancy>[] }) {
  return (
    <div className="rounded-2xl border border-[#e5ebe2] bg-[#fbfcfb] p-4">
      <ConsorzioUnitHeader unit={unit} />
      <ConsorzioUnitMetrics unit={unit} />
      <ConsorzioOwners owners={unit.intestatari_proprietari} />
      <div className="mt-4"><DataTable data={unit.occupancies} columns={columns} initialPageSize={6} emptyTitle="Nessuna occupazione" /></div>
    </div>
  );
}

export function ConsorzioPanel({ consorzio, isLoading, columns }: {
  consorzio: CatParticellaConsorzio | null;
  isLoading: boolean;
  columns: ColumnDef<Occupancy>[];
}) {
  return (
    <article id="catasto-consortile" className="panel-card scroll-mt-20" tabIndex={-1} aria-labelledby="catasto-consortile-title">
      <div className="flex items-baseline justify-between gap-4"><h2 id="catasto-consortile-title" className="text-lg font-semibold text-gray-900">Catasto consortile</h2><p className="text-sm text-gray-600">{isLoading ? "Caricamento…" : `${consorzio?.units.length ?? 0} unità`}</p></div>
      {isLoading && !consorzio ? <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">Caricamento…</div> : !consorzio || consorzio.units.length === 0 ? <div className="mt-4 rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">Nessun dato consortile ancora consolidato per questa particella.</div> : <div className="mt-4 space-y-4">{consorzio.units.map((unit) => <ConsorzioUnitCard key={unit.id} unit={unit} columns={columns} />)}</div>}
    </article>
  );
}
