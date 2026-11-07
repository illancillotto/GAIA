import type {
  CatAnagraficaMatch,
  CatCapacitasIntestatario,
  CatConsorzioOccupancy,
  CatConsorzioUnit,
} from "@/types/catasto";
import {
  formatDateTime,
  formatHectares,
  formatIndice,
  renderResolutionLabel,
} from "@/app/catasto/particelle/[id]/particella-detail-helpers";
import { formatCoordinate } from "@/components/catasto/gis/ParticellaGisDialogHeader";
import type { ParticellaDetailState } from "@/components/catasto/anagrafica/useParticellaDetailDialog";

function formatHaFromMq(value: string | number | null | undefined): string {
  if (value == null) return "—";
  const mq = typeof value === "number" ? value : Number(value);
  const ha = (Number.isFinite(mq) ? mq : 0) / 10_000;
  return `${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ha)} ha`;
}

function DetailKeyValue({
  label,
  value,
  emphasized = false,
}: {
  label: string;
  value: string;
  emphasized?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#eef2ef] py-2 last:border-b-0 last:pb-0">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7b877f]">{label}</span>
      <span className={`text-right text-sm ${emphasized ? "font-semibold text-[#173426]" : "text-gray-700"}`}>{value}</span>
    </div>
  );
}

export function DetailPanel({
  eyebrow,
  title,
  children,
  tone = "default",
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
  tone?: "default" | "soft";
}) {
  const className =
    tone === "soft"
      ? "rounded-2xl border border-[#d9e7dc] bg-[#f8fbf8] p-4"
      : "rounded-2xl border border-[#e7ece8] bg-white p-4";
  return (
    <section className={className}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7b877f]">{eyebrow}</p>
      <h3 className="mt-1 text-sm font-semibold text-[#173426]">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function SummaryTile({
  label,
  value,
  accent = "default",
}: {
  label: string;
  value: string;
  accent?: "default" | "success" | "info";
}) {
  const tone =
    accent === "success"
      ? "border-[#dbeadc] bg-[#f6fbf6] text-[#173426]"
      : accent === "info"
        ? "border-[#dfe7f2] bg-[#f8fbff] text-[#173426]"
        : "border-[#e7ece8] bg-white text-[#173426]";
  return (
    <div className={`rounded-2xl border px-4 py-3 ${tone}`}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#7b877f]">{label}</p>
      <p className="mt-2 text-lg font-semibold">{value}</p>
    </div>
  );
}

function IntestatarioProprietarioCard({ owner }: { owner: CatCapacitasIntestatario }) {
  return (
    <div className="rounded-lg border border-white bg-white px-3 py-2 text-sm text-gray-700">
      <p className="font-medium text-gray-900">
        {owner.denominazione ?? "—"}
        {owner.deceduto ? <span className="ml-2 text-xs font-medium text-rose-700">Deceduto</span> : null}
      </p>
      <p className="mt-1 text-xs text-gray-500">
        CF: <span className="font-medium text-gray-700">{owner.codice_fiscale ?? "—"}</span>
        {" · "}Titolo: <span className="font-medium text-gray-700">{owner.titoli ?? "—"}</span>
      </p>
      {owner.person ? (
        <div className="mt-2 rounded-md border border-emerald-100 bg-emerald-50 px-2 py-1.5">
          <p className="text-xs font-medium text-emerald-800">Anagrafica GAIA corrente</p>
          <p className="mt-1 text-xs text-emerald-700">
            {owner.person.cognome} {owner.person.nome} · {owner.person.codice_fiscale}
          </p>
          <p className="mt-1 text-xs text-emerald-700">
            Storico anagrafica: {owner.person_snapshots.length} snapshot
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  busy,
  countLabel,
}: {
  eyebrow: string;
  title: string;
  description: string;
  busy: boolean;
  countLabel: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7b877f]">{eyebrow}</p>
        <p className="mt-1 text-sm font-semibold text-[#173426]">{title}</p>
        <p className="mt-1 text-sm text-gray-500">{description}</p>
      </div>
      <p className="rounded-full border border-[#e7ece8] bg-[#f8fbf8] px-2.5 py-1 text-xs font-medium text-[#4c5d52]">{busy ? "Caricamento…" : countLabel}</p>
    </div>
  );
}

export function InlineAlert({ message, className }: { message: string | null; className: string }) {
  return message ? (
    <div className={className}>
      {message}
    </div>
  ) : null;
}

type ParticellaDetailHeaderProps = Pick<ParticellaDetailState, "reference" | "particella" | "busy" | "syncBusy"> & {
  match: CatAnagraficaMatch;
  handleSyncParticella: () => Promise<void>;
  onClose: () => void;
};

export function ParticellaDetailHeader({
  reference,
  match,
  particella,
  busy,
  syncBusy,
  handleSyncParticella,
  onClose,
}: ParticellaDetailHeaderProps) {
  return (
    <div className="border-b border-gray-100 px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#6b7b70]">Dettaglio particella</p>
          <p className="mt-1 text-xl font-semibold text-[#173426]">{reference}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-[#d8e4da] bg-[#f6fbf7] px-2.5 py-1 font-medium text-[#1d4e35]">
              {match.comune ?? "Comune —"}
            </span>
            <span className="rounded-full border border-[#e5e7eb] bg-white px-2.5 py-1 font-medium text-gray-600">
              Capacitas {match.cod_comune_capacitas ?? "—"}
            </span>
            <span className="rounded-full border border-[#e5e7eb] bg-white px-2.5 py-1 font-medium text-gray-600">
              Distretto {match.num_distretto ?? "—"}
            </span>
            {particella?.fuori_distretto ? (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800">Fuori distretto</span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a className="btn-secondary" href={`/catasto/particelle/${match.particella_id}`} target="_blank" rel="noreferrer">
            Apri scheda completa
          </a>
          <button type="button" className="btn-primary" disabled={busy || syncBusy} onClick={() => void handleSyncParticella()}>
            {syncBusy ? "Sincronizzazione…" : "Sincronizza con Capacitas"}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}

type ParticellaGeometryPanelProps = Pick<ParticellaDetailState, "busy" | "geojson" | "centroid" | "setGisOpen"> & {
  match: CatAnagraficaMatch;
};

export function ParticellaGeometryPanel({ match, busy, geojson, centroid, setGisOpen }: ParticellaGeometryPanelProps) {
  return (
    <DetailPanel eyebrow="Geometria" title="Mappa e coordinate">
      <div className="space-y-3 text-sm text-gray-700">
        <div className="grid gap-2">
          <DetailKeyValue
            label="Tipo"
            value={busy ? "Caricamento…" : ((geojson?.properties?.["geometry_type"] as string | undefined) ?? "—")}
          />
          <DetailKeyValue label="Latitudine" value={formatCoordinate(centroid?.lat)} />
          <DetailKeyValue label="Longitudine" value={formatCoordinate(centroid?.lon)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary !px-3 !py-1.5 text-xs"
            disabled={!geojson}
            onClick={() => {
              // Reachable only with geojson: the button is disabled when `!geojson`.
              setGisOpen(true);
            }}
          >
            Apri GeoJSON
          </button>
          <button
            type="button"
            className="btn-secondary !px-3 !py-1.5 text-xs"
            disabled={!geojson}
            onClick={() => {
              // Reachable only with geojson: the button is disabled when `!geojson`.
              const blob = new Blob([JSON.stringify(geojson, null, 2)], { type: "application/geo+json" });
              const url = URL.createObjectURL(blob);
              const anchor = window.document.createElement("a");
              anchor.href = url;
              anchor.download = `particella-${match.foglio}-${match.particella}${match.subalterno ? `-${match.subalterno}` : ""}.geojson`;
              anchor.click();
              setTimeout(() => URL.revokeObjectURL(url), 30_000);
            }}
          >
            Scarica GeoJSON
          </button>
          <a
            className="btn-secondary !px-3 !py-1.5 text-xs"
            href={centroid ? `https://www.openstreetmap.org/?mlat=${centroid.lat}&mlon=${centroid.lon}#map=18/${centroid.lat}/${centroid.lon}` : "#"}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!centroid}
            onClick={(e) => {
              if (!centroid) e.preventDefault();
            }}
          >
            Visualizza su mappa
          </a>
        </div>
        {!centroid && !busy ? <p className="text-xs text-gray-500">Centroid non disponibile (geometria assente o non calcolabile).</p> : null}
      </div>
    </DetailPanel>
  );
}

type ParticellaDetailSummaryProps = Pick<
  ParticellaDetailState,
  "particella" | "syncMessage" | "error" | "busy" | "geojson" | "centroid" | "setGisOpen"
> & {
  match: CatAnagraficaMatch;
};

export function ParticellaDetailSummary({
  match,
  particella,
  syncMessage,
  error,
  busy,
  geojson,
  centroid,
  setGisOpen,
}: ParticellaDetailSummaryProps) {
  const superficieGrafica = formatHaFromMq(particella?.superficie_grafica_mq ?? match.superficie_grafica_mq);
  const coltura = particella?.indice_irriguo_coltura ?? "—";
  const tariffaFinale = `${formatIndice(particella?.indice_irriguo_finale)} €/ha`;
  const costoStimato = `${formatIndice(particella?.indice_irriguo_importo_stimato)} €`;

  return (
    <>
      <div className="rounded-xl border border-[#d9e7dc] bg-[#f5faf5] px-4 py-3 text-sm text-gray-700">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-gray-900">Ultimo aggiornamento Capacitas:</span>
          <span>{formatDateTime(particella?.capacitas_last_sync_at)}</span>
          {particella?.capacitas_last_sync_status ? (
            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-[#1D4E35]">{particella.capacitas_last_sync_status}</span>
          ) : null}
        </div>
        {syncMessage ? <p className="mt-1 text-sm text-[#1D4E35]">{syncMessage}</p> : null}
        {particella?.capacitas_last_sync_error ? <p className="mt-1 text-sm text-amber-700">{particella.capacitas_last_sync_error}</p> : null}
      </div>

      {error ? (
        <div className="mt-4 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-medium">Errore</p>
          <p className="mt-1">{error}</p>
        </div>
      ) : null}

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SummaryTile label="Sup. grafica" value={superficieGrafica} />
        <SummaryTile label="Coltura ruolo" value={coltura} />
        <SummaryTile
          label="Tariffa finale"
          value={tariffaFinale}
          accent="success"
        />
        <SummaryTile
          label="Costo stimato"
          value={costoStimato}
          accent="info"
        />
      </div>

      <div className="mt-4 grid gap-3 xl:grid-cols-[1.2fr_1.2fr_1fr]">
        <DetailPanel eyebrow="Catasto" title="Riferimenti territoriali" tone="soft">
          <div>
            <DetailKeyValue label="Sup. catastale" value={formatHaFromMq(match.superficie_mq)} />
            <DetailKeyValue label="Sup. grafica" value={superficieGrafica} />
            <DetailKeyValue label="Fonte" value={particella?.source_type ?? "—"} />
            <DetailKeyValue label="Fuori distretto" value={particella ? (particella.fuori_distretto ? "Sì" : "No") : "—"} />
          </div>
        </DetailPanel>

        <DetailPanel eyebrow="Tariffa irrigua" title="Preview da delibera 2025">
          <div>
            <DetailKeyValue label="Coltura" value={coltura} emphasized />
            <DetailKeyValue label="Sup. irrigata ruolo" value={formatHectares(particella?.indice_irriguo_sup_irrigata_ha)} />
            <DetailKeyValue label="Tariffa base IB 1,00" value={`${formatIndice(particella?.indice_irriguo_base)} €/ha`} />
            <DetailKeyValue label="IB territoriale" value={formatIndice(particella?.indice_irriguo_moltiplicatore)} />
            <DetailKeyValue label="Tariffa finale" value={tariffaFinale} emphasized />
            <DetailKeyValue label="Tariffa contatore" value={`${formatIndice(particella?.indice_irriguo_euro_mc)} €/mc`} />
            <DetailKeyValue label="Costo stimato" value={costoStimato} emphasized />
            <DetailKeyValue label="Anno indice" value={String(particella?.indice_irriguo_anno_riferimento ?? "—")} />
          </div>
        </DetailPanel>

        <ParticellaGeometryPanel match={match} busy={busy} geojson={geojson} centroid={centroid} setGisOpen={setGisOpen} />
      </div>
    </>
  );
}

export function ConsorzioUnitCard({ unit }: { unit: CatConsorzioUnit }) {
  return (
    <div className="rounded-2xl border border-[#e7ece8] bg-[#fbfcfb] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-[#173426]">
            Unità {unit.foglio ?? "—"}/{unit.particella ?? "—"}{unit.subalterno ? `/${unit.subalterno}` : ""}
          </p>
          <p className="mt-1 text-sm text-gray-600">
            Reale: <span className="font-medium text-gray-800">{unit.comune_label ?? unit.cod_comune_capacitas ?? "—"}</span>
            {" · "}
            Sorgente: <span className="font-medium text-gray-800">{unit.source_comune_resolved_label ?? unit.source_comune_label ?? unit.source_cod_comune_capacitas ?? "—"}</span>
          </p>
        </div>
        <span className="rounded-full bg-[#eef5f1] px-2.5 py-1 text-xs font-medium text-[#1D4E35]">
          {renderResolutionLabel(unit.comune_resolution_mode)}
        </span>
      </div>
      <div className="mt-2 space-y-1 text-sm text-gray-700">
        <DetailKeyValue label="Belfiore sorgente" value={unit.source_codice_catastale ?? "—"} />
        <DetailKeyValue label="Occupazioni" value={String(unit.occupancies.length)} />
        {unit.occupancies.length > 0 ? (
          <DetailKeyValue
            label="CCO"
            value={unit.occupancies
              .slice(0, 3)
              .map((occ: CatConsorzioOccupancy) => occ.cco ?? "—")
              .join(", ")}
          />
        ) : null}
      </div>
      <div className="mt-3 rounded-lg border border-gray-100 bg-gray-50 p-3">
        <p className="text-xs font-medium uppercase tracking-widest text-gray-400">Intestatari Proprietari</p>
        {unit.intestatari_proprietari.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">Nessun intestatario strutturato ancora disponibile.</p>
        ) : (
          <div className="mt-2 space-y-2">
            {unit.intestatari_proprietari.slice(0, 5).map((owner: CatCapacitasIntestatario) => (
              <IntestatarioProprietarioCard key={owner.id} owner={owner} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
