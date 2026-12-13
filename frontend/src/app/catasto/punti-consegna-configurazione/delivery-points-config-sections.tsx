import type { CatDeliveryPointsImportConfig } from "@/types/catasto";

function formatDateTime(value: string | null): string {
  if (!value) return "Mai";
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

type DeliveryPointsSourceSectionProps = {
  config: CatDeliveryPointsImportConfig | null;
  rootPath: string;
  setRootPath: (value: string) => void;
  configLocked: boolean;
  loading: boolean;
  saving: boolean;
  importing: boolean;
  handleSave: () => Promise<void>;
  handleImport: () => Promise<void>;
};

export function DeliveryPointsSourceSection({
  config,
  rootPath,
  setRootPath,
  configLocked,
  loading,
  saving,
  importing,
  handleSave,
  handleImport,
}: DeliveryPointsSourceSectionProps) {
  return (
    <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-sm">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div>
          <label className="block text-sm font-medium text-slate-700" htmlFor="delivery-points-root-path">
            Cartella sorgente NAS
          </label>
          <input
            id="delivery-points-root-path"
            className="form-control mt-2"
            disabled={configLocked}
            onChange={(event) => setRootPath(event.target.value)}
            placeholder="/mnt/nas-catasto/PUNTI_CONSEGNA 2026_DEF"
            value={rootPath}
          />
          <p className="mt-3 text-xs text-slate-500">
            La cartella deve contenere le sottocartelle{" "}
            <code>{config?.expected_with_meter_dir ?? "Punti_Cons-Con_contatoti"}</code> e{" "}
            <code>{config?.expected_without_meter_dir ?? "Punti_Cons-Con_Senza_contatoti"}</code>.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          <p className="font-semibold text-slate-900">Ultimo aggiornamento config</p>
          <p className="mt-2">
            {config?.updated_by ? `${config.updated_by} · ${formatDateTime(config.updated_at)}` : "Configurazione non ancora salvata."}
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <button className="btn-primary" disabled={configLocked} onClick={() => void handleSave()} type="button">
          {saving ? "Salvataggio..." : "Salva configurazione"}
        </button>
        <button
          className="btn-secondary"
          disabled={loading || importing || !((config?.root_path ?? rootPath).trim())}
          onClick={() => void handleImport()}
          type="button"
        >
          {importing ? "Import in corso..." : "Importa dal NAS"}
        </button>
      </div>
    </section>
  );
}

type GisCacheSectionProps = {
  cacheMessage: string | null;
  loading: boolean;
  cacheRefreshing: boolean;
  handleRefreshGisCache: () => Promise<void>;
};

export function GisCacheSection({
  cacheMessage,
  loading,
  cacheRefreshing,
  handleRefreshGisCache,
}: GisCacheSectionProps) {
  return (
    <section className="rounded-[2rem] border border-amber-100 bg-amber-50 p-6 shadow-sm">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">Cache GIS</p>
          <h2 className="mt-2 text-xl font-semibold text-slate-950">Aggiorna le tile GIS</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Usa questa funzione dopo un import se la mappa continua a mostrare dati vecchi o incompleti. Aggiorna punti, canali,
            particelle e distretti; le mappe aperte ricaricheranno le tile alla prossima apertura o refresh.
          </p>
          {cacheMessage ? <p className="mt-3 text-sm font-medium text-emerald-700">{cacheMessage}</p> : null}
        </div>
        <div className="flex items-center lg:justify-end">
          <button
            className="btn-secondary"
            disabled={loading || cacheRefreshing}
            onClick={() => void handleRefreshGisCache()}
            type="button"
          >
            {cacheRefreshing ? "Aggiornamento..." : "Aggiorna cache GIS"}
          </button>
        </div>
      </div>
    </section>
  );
}
