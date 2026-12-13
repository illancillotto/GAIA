import type { WikiRequestArtifact } from "@/types/api";

function formatSnapshotValue(value: unknown): string {
  if (value == null) return "n/d";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((item) => formatSnapshotValue(item)).join(", ");
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function humanizeSnapshotKey(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

const MODULE_CONTEXT_FIELDS = [
  { label: "Modulo", key: "module", valueClassName: "mt-1 text-sm" },
  { label: "Route", key: "route_type", valueClassName: "mt-1 text-sm" },
  { label: "Entity ID", key: "entity_id", valueClassName: "mt-1 text-sm break-words" },
  { label: "Route Key", key: "route_key", valueClassName: "mt-1 text-sm break-words" },
] as const;

type DownloadArtifact = (artifact: WikiRequestArtifact) => void | Promise<void>;

type ArtifactDownloadButtonProps = {
  artifact: WikiRequestArtifact;
  label: string;
  className: string;
  downloadingArtifactId: string | null;
  onDownloadArtifact: DownloadArtifact;
};

export function WikiArtifactDownloadButton({
  artifact,
  label,
  className,
  downloadingArtifactId,
  onDownloadArtifact,
}: ArtifactDownloadButtonProps) {
  return (
    <button
      type="button"
      onClick={() => void onDownloadArtifact(artifact)}
      disabled={downloadingArtifactId === artifact.id}
      className={className}
    >
      {downloadingArtifactId === artifact.id ? "Download..." : label}
    </button>
  );
}

type ModuleSnapshotSectionProps = {
  moduleSnapshot: Record<string, unknown> | null;
  moduleSnapshotEntity: Record<string, unknown> | null;
  moduleSnapshotFilters: Record<string, unknown> | null;
  moduleSnapshotActiveTabs: unknown[];
  uiSnapshotArtifact: WikiRequestArtifact | null;
  downloadingArtifactId: string | null;
  onDownloadArtifact: DownloadArtifact;
};

export function WikiModuleSnapshotSection({
  moduleSnapshot,
  moduleSnapshotActiveTabs,
  moduleSnapshotEntity,
  moduleSnapshotFilters,
  uiSnapshotArtifact,
  downloadingArtifactId,
  onDownloadArtifact,
}: ModuleSnapshotSectionProps) {
  return moduleSnapshot ? (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Contesto modulo</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {MODULE_CONTEXT_FIELDS.map((field) => (
            <div key={field.key}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700/80">{field.label}</p>
              <p className={field.valueClassName}>{formatSnapshotValue(moduleSnapshot[field.key])}</p>
            </div>
          ))}
        </div>
        {moduleSnapshotActiveTabs.length > 0 ? (
          <div className="mt-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700/80">Tab attivi</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {moduleSnapshotActiveTabs.map((item) => (
                <span key={String(item)} className="rounded-full border border-emerald-200 bg-white px-2 py-1 text-[11px] font-medium text-emerald-900">
                  {formatSnapshotValue(item)}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {moduleSnapshotEntity ? (
        <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm text-gray-700">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Stato operativo catturato</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {Object.entries(moduleSnapshotEntity).map(([key, value]) => (
              <div key={key}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">{humanizeSnapshotKey(key)}</p>
                <p className="mt-1 break-words text-sm text-gray-800">{formatSnapshotValue(value)}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {moduleSnapshotFilters && Object.keys(moduleSnapshotFilters).length > 0 ? (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">Filtri e parametri attivi</p>
            {/* moduleSnapshotFilters deriva da uiSnapshotArtifact.payload: qui l'artifact non e mai null. */}
            <WikiArtifactDownloadButton
              artifact={uiSnapshotArtifact!}
              label="Scarica snapshot JSON"
              className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-xs font-medium text-sky-900 disabled:opacity-50"
              downloadingArtifactId={downloadingArtifactId}
              onDownloadArtifact={onDownloadArtifact}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(moduleSnapshotFilters).map(([key, value]) => (
              <span key={key} className="rounded-full border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-medium text-sky-900">
                {humanizeSnapshotKey(key)}: {formatSnapshotValue(value)}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  ) : null;
}

type SnapshotTechnicalDetailsProps = {
  screenshotMetaArtifact: WikiRequestArtifact | null;
  uiSnapshotArtifact: WikiRequestArtifact | null;
};

export function WikiSnapshotTechnicalDetails({
  screenshotMetaArtifact,
  uiSnapshotArtifact,
}: SnapshotTechnicalDetailsProps) {
  return (
    <details className="rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm text-gray-700">
      <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">
        Dettagli tecnici snapshot
      </summary>
      <div className="mt-3 space-y-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">Metadata screenshot</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-xs text-gray-600">
            {JSON.stringify(screenshotMetaArtifact?.payload ?? {}, null, 2)}
          </pre>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">Snapshot UI completo</p>
          <pre className="mt-2 max-h-[20rem] overflow-auto whitespace-pre-wrap text-xs text-gray-600">
            {JSON.stringify(uiSnapshotArtifact?.payload ?? {}, null, 2)}
          </pre>
        </div>
      </div>
    </details>
  );
}
