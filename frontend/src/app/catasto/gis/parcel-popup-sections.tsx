import { PopupFiscalButton } from "@/components/catasto/gis/gis-popup-parts";
import type { ParticellaPopupData } from "@/types/gis";

type ParcelRecordDataCardProps = { popupParticella: ParticellaPopupData; popupRecordState: string };

/** Raw cat_particella record data shown for parcels with an incomplete cadastral key. */
export function ParcelRecordDataCard({ popupParticella, popupRecordState }: ParcelRecordDataCardProps) {
  return (
    <div className="mt-3 rounded-2xl border border-fuchsia-200 bg-fuchsia-50/80 px-3 py-3 text-xs text-fuchsia-950">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-fuchsia-700">
        Dati record cat_particella
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-fuchsia-100 bg-white/80 px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-fuchsia-500">ID GIS</div>
          <div className="mt-1 break-all font-mono text-[11px] text-fuchsia-900">{popupParticella.id}</div>
        </div>
        <div className="rounded-xl border border-fuchsia-100 bg-white/80 px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-fuchsia-500">Stato record</div>
          <div className="mt-1 font-semibold text-fuchsia-900">{popupRecordState}</div>
        </div>
        <div className="rounded-xl border border-fuchsia-100 bg-white/80 px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-fuchsia-500">Sorgente</div>
          <div className="mt-1 font-semibold text-fuchsia-900">{popupParticella.source_type ?? "ND"}</div>
        </div>
        <div className="rounded-xl border border-fuchsia-100 bg-white/80 px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-fuchsia-500">Cod. comune Capacitas</div>
          <div className="mt-1 font-semibold text-fuchsia-900">{popupParticella.cod_comune_capacitas ?? "-"}</div>
        </div>
        <div className="rounded-xl border border-fuchsia-100 bg-white/80 px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-fuchsia-500">CFM</div>
          <div className="mt-1 font-semibold text-fuchsia-900">{popupParticella.cfm ?? "-"}</div>
        </div>
        <div className="rounded-xl border border-fuchsia-100 bg-white/80 px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-fuchsia-500">Chiave catastale</div>
          <div className="mt-1 font-semibold text-fuchsia-900">
            {popupParticella.codice_catastale ?? "-"} · Fg. {popupParticella.foglio ?? "-"} · Part. {popupParticella.particella ?? "-"}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Warning about a GIS record whose cadastral key is still incomplete. */
export function ParcelIncompleteRecordNotice({ popupParticella }: { popupParticella: ParticellaPopupData }) {
  return (
    <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-950">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-700">
        Record GIS incompleto
      </div>
      <div className="mt-1 font-medium">
        Questo poligono e presente nel layer GIS ma non ha ancora una chiave catastale completa.
      </div>
      <div className="mt-1 text-[11px] leading-4 text-amber-900">
        Ruolo, titolare, distretto e scheda particella possono risultare assenti o non riconciliati finche il record non viene riallineato.
      </div>
      {popupParticella.missing_fields.length > 0 ? (
        <div className="mt-2 rounded-xl border border-amber-100 bg-white/70 px-2.5 py-2 text-[11px] text-amber-900">
          <span className="font-semibold">Campi mancanti:</span> {popupParticella.missing_fields.join(", ")}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-amber-900">
        <span>Sorgente: <span className="font-semibold">{popupParticella.source_type ?? "ND"}</span></span>
        <span>Ruolo: <span className="font-semibold">{popupParticella.ha_ruolo ? "esatto" : popupParticella.ha_ruolo_inferito ? "inferito" : "assente"}</span></span>
      </div>
    </div>
  );
}

type ParcelSwappedCapacitasNoticeProps = {
  popupParticella: ParticellaPopupData;
  swappedCapacitas: NonNullable<ParticellaPopupData["swapped_capacitas"]>;
};

/** Notice shown when the Capacitas/role municipality differs from the GAIA one. */
export function ParcelSwappedCapacitasNotice({ popupParticella, swappedCapacitas }: ParcelSwappedCapacitasNoticeProps) {
  return (
    <div className="mt-3 rounded-2xl border border-orange-200 bg-orange-50 px-3 py-3 text-xs text-orange-950">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-orange-700">
        Comune Capacitas diverso
      </div>
      <div className="mt-1 font-semibold">
        GAIA: {popupParticella.nome_comune ?? popupParticella.codice_catastale ?? "Comune ND"}
      </div>
      <div className="mt-0.5 text-orange-900">
        Capacitas/Ruolo:{" "}
        {swappedCapacitas.source_comune_nome ??
          swappedCapacitas.source_codice_catastale ??
          "Comune ND"}{" "}
        · Rif. {swappedCapacitas.source_foglio ?? "-"}/
        {swappedCapacitas.source_particella ?? "-"}
        {swappedCapacitas.source_subalterno ? `/${swappedCapacitas.source_subalterno}` : ""}
      </div>
    </div>
  );
}

type ParcelTitolareDetailsProps = {
  titolare: NonNullable<ParticellaPopupData["titolare"]>;
  popupSubjectLookupBusy: boolean;
  popupSubjectLookupError: string | null;
  popupCapacitasBusy: boolean;
  handleOpenPopupSubject: () => Promise<void>;
  handleOpenPopupCapacitas: () => Promise<void>;
};

/** Linked owner details of the parcel popup: identifiers, lookup error and Capacitas link. */
export function ParcelTitolareDetails({
  titolare,
  popupSubjectLookupBusy,
  popupSubjectLookupError,
  popupCapacitasBusy,
  handleOpenPopupSubject,
  handleOpenPopupCapacitas,
}: ParcelTitolareDetailsProps) {
  return (
    <>
      <div className="mt-1 truncate text-sm font-semibold text-slate-900">
        {titolare.denominazione ?? "Nominativo non disponibile"}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
        {titolare.codice_fiscale ? (
          <PopupFiscalButton
            label="CF"
            value={titolare.codice_fiscale}
            busy={popupSubjectLookupBusy}
            onOpen={handleOpenPopupSubject}
          />
        ) : titolare.partita_iva ? (
          <PopupFiscalButton
            label="P.IVA"
            value={titolare.partita_iva}
            busy={popupSubjectLookupBusy}
            onOpen={handleOpenPopupSubject}
          />
        ) : null}
        {titolare.titoli ? <span>{titolare.titoli}</span> : null}
      </div>
      {popupSubjectLookupError ? (
        <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
          {popupSubjectLookupError}
        </div>
      ) : null}
      {titolare.cco ? (
        <button
          type="button"
          onClick={() => void handleOpenPopupCapacitas()}
          disabled={popupCapacitasBusy}
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 underline underline-offset-2 disabled:cursor-wait disabled:opacity-70"
        >
          <span className="material-symbols-outlined text-[14px]">open_in_new</span>
          {popupCapacitasBusy ? "Apertura Capacitas..." : "Apri intestatario su Capacitas"}
        </button>
      ) : null}
    </>
  );
}
