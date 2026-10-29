import { formatRiordinoDate, formatRiordinoLabel } from "@/components/riordino/shared/format";
import type { GeoJSONFeature } from "@/types/catasto";
import type { RiordinoGisLink, RiordinoParcelLink } from "@/types/riordino";

const SYNC_STATUSES = ["manual", "pending", "synced"];

type RiordinoGisParcelListItemProps = {
  parcel: RiordinoParcelLink;
  parcelGeojson: Record<string, GeoJSONFeature>;
  onOpen: () => void;
};

export function RiordinoGisParcelListItem({ parcel, parcelGeojson, onOpen }: RiordinoGisParcelListItemProps) {
  const canOpenGis = Boolean(parcel.cat_particella_id && parcelGeojson[parcel.cat_particella_id]);
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">
            Fg.{parcel.foglio} Part.{parcel.particella}
            {parcel.subalterno ? ` Sub.${parcel.subalterno}` : ""}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {parcel.cat_particella_nome_comune ?? "Comune n/d"} · Distretto {parcel.cat_particella_num_distretto ?? "—"}
          </p>
        </div>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
          {formatRiordinoLabel(parcel.cat_particella_match_status ?? "unmatched")}
        </span>
      </div>
      {parcel.cat_particella_match_reason ? <p className="mt-2 text-xs text-amber-700">{formatRiordinoLabel(parcel.cat_particella_match_reason)}</p> : null}
      <button
        type="button"
        className="btn-secondary mt-3 !px-3 !py-1.5 text-xs"
        disabled={!canOpenGis}
        onClick={onOpen}
      >
        Apri in mappa
      </button>
    </div>
  );
}

type RiordinoGisLinkListItemProps = {
  link: RiordinoGisLink;
  syncStatus: string | undefined;
  busy: boolean;
  onSyncStatusChange: (value: string) => void;
  onSyncUpdate: () => void;
};

export function RiordinoGisLinkListItem({ link, syncStatus, busy, onSyncStatusChange, onSyncUpdate }: RiordinoGisLinkListItemProps) {
  return (
    <div className="rounded-2xl border border-gray-100 px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-gray-900">{link.layer_name}</p>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{formatRiordinoLabel(link.sync_status)}</span>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        Feature {link.feature_id || "—"} • Geometry {link.geometry_ref || "—"} • Sync {formatRiordinoDate(link.last_synced_at, true)}
      </p>
      {link.notes ? <p className="mt-2 text-sm text-gray-600">{link.notes}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <select
          className="form-control max-w-[220px]"
          value={syncStatus ?? link.sync_status}
          onChange={(event) => onSyncStatusChange(event.target.value)}
        >
          {SYNC_STATUSES.map((status) => (
            <option key={status} value={status}>{formatRiordinoLabel(status)}</option>
          ))}
        </select>
        <button className="btn-secondary" disabled={busy} onClick={onSyncUpdate} type="button">
          Aggiorna sync
        </button>
      </div>
    </div>
  );
}
