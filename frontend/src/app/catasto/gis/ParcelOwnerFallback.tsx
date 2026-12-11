import type { PopupTitolareStatus } from "@/app/catasto/gis/use-popup-titolare";

type Props = {
  status: PopupTitolareStatus;
  hasRole: boolean;
};

export default function ParcelOwnerFallback({ status, hasRole }: Props) {
  if (status === "loading") {
    return (
      <div role="status" className="mt-1 animate-pulse text-xs font-medium text-slate-500">
        Titolare in caricamento da Capacitas...
      </div>
    );
  }
  if (status === "failed") {
    return (
      <div className="mt-1 text-xs font-medium text-amber-800">
        Ricerca del titolare non riuscita. Seleziona di nuovo la particella per riprovare.
      </div>
    );
  }
  if (hasRole) {
    return (
      <div className="mt-1 space-y-1">
        <div className="text-xs font-medium text-slate-600">
          Particella a ruolo, ma titolare non ancora riconciliato nel GIS.
        </div>
        <div className="text-[11px] text-slate-500">
          Il ruolo esiste, ma manca ancora il collegamento a utenza/intestatario per questa particella.
        </div>
      </div>
    );
  }
  return (
    <div className="mt-1 text-xs font-medium text-slate-500">
      Nessun titolare collegato alla particella.
    </div>
  );
}
