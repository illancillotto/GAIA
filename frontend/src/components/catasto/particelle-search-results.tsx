import type { ColumnDef } from "@tanstack/react-table";

import { DataTable } from "@/components/table/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { CopyIcon, SearchIcon } from "@/components/ui/icons";
import type { CatParticella } from "@/types/catasto";

function formatHaFromMq(value: string | number): string {
  const mq = typeof value === "number" ? value : Number(value);
  const ha = (Number.isFinite(mq) ? mq : 0) / 10_000;
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ha);
}

function surfaceHaColumn(
  header: string,
  id: string,
  field: "superficie_mq" | "superficie_grafica_mq",
): ColumnDef<CatParticella> {
  return {
    header,
    id,
    cell: ({ row }) => {
      const mq = row.original[field];
      return <span className="text-sm text-gray-700">{mq ? `${formatHaFromMq(mq)} ha` : "—"}</span>;
    },
  };
}

export function particellaReferenceText(particella: CatParticella): string {
  return [
    particella.nome_comune ?? particella.codice_catastale ?? particella.cod_comune_capacitas ?? "",
    `Foglio ${particella.foglio ?? "—"}`,
    `Particella ${particella.particella ?? "—"}`,
    particella.subalterno ? `Sub ${particella.subalterno}` : null,
  ]
    .filter(Boolean)
    .join(" - ");
}

function copyParticellaColumn(
  copiedParticellaId: string | null,
  onCopy: (particella: CatParticella) => Promise<void>,
): ColumnDef<CatParticella> {
  return {
    header: "",
    id: "copy",
    cell: ({ row }) => (
      <button
        type="button"
        title="Copia"
        aria-label="Copia"
        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${
          copiedParticellaId === row.original.id
            ? "bg-[#1D4E35] text-white"
            : "border border-[#d7e4da] bg-white text-[#1D4E35] hover:border-[#b7cbbd] hover:bg-[#f7fbf8]"
        }`}
        onClick={(event) => {
          event.stopPropagation();
          void onCopy(row.original);
        }}
      >
        <CopyIcon className="h-4 w-4" />
      </button>
    ),
  };
}

export function buildParticelleColumns(
  copiedParticellaId: string | null,
  onCopy: (particella: CatParticella) => Promise<void>,
): ColumnDef<CatParticella>[] {
  return [
    copyParticellaColumn(copiedParticellaId, onCopy),
    {
      header: "Comune",
      accessorKey: "nome_comune",
      cell: ({ row }) => (
        <div>
          <p className="text-sm font-medium text-gray-900">{row.original.nome_comune ?? row.original.cod_comune_capacitas}</p>
          <p className="text-xs text-gray-400">Codice Capacitas {row.original.cod_comune_capacitas}</p>
        </div>
      ),
    },
    {
      header: "Riferimento",
      id: "rif",
      cell: ({ row }) => (
        <span className="text-sm text-gray-700">
          Fg.{row.original.foglio} Part.{row.original.particella}
          {row.original.subalterno ? ` Sub.${row.original.subalterno}` : ""}
        </span>
      ),
    },
    {
      header: "Distretto",
      accessorKey: "num_distretto",
      cell: ({ row }) => <span className="text-sm text-gray-700">{row.original.num_distretto ?? "—"}</span>,
    },
    surfaceHaColumn("Sup. catastale (ha)", "supCatastale", "superficie_mq"),
    surfaceHaColumn("Sup. grafica (ha)", "supGrafica", "superficie_grafica_mq"),
    {
      header: "CF / P.IVA",
      id: "utenzaCf",
      cell: ({ row }) => {
        const [tone, missingCf] = row.original.ha_anagrafica
          ? ["text-gray-700", "—"]
          : ["font-medium text-[#9f1239]", "Senza anagrafica"];
        return <span className={`text-sm ${tone}`}>{row.original.utenza_cf ?? missingCf}</span>;
      },
    },
    {
      header: "Denominazione",
      id: "utenzaDenominazione",
      cell: ({ row }) => (
        row.original.ha_anagrafica ? (
          <span className="text-sm text-gray-700">{row.original.utenza_denominazione ?? "—"}</span>
        ) : (
          <div className="space-y-1">
            <span className="inline-flex rounded-full bg-[#fff1f2] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9f1239] ring-1 ring-[#fecdd3]">
              Senza anagrafica
            </span>
            <p className="text-xs text-[#7f1d1d]">Particella trovata, ma senza anagrafica collegata.</p>
          </div>
        )
      ),
    },
  ];
}

export function emptyResultsDescription(
  isRuoloOnly: boolean,
  filters: { soloConAnagrafica: boolean; soloARuolo: boolean },
): string {
  return isRuoloOnly
    ? "Non ci sono particelle a ruolo per i filtri correnti. Se il risultato resta vuoto anche senza altri filtri, verifica che l'archivio Ruolo sia stato importato e collegato al Catasto."
    : filters.soloARuolo
      ? "Non ci sono particelle collegate al ruolo per i filtri correnti. Se il risultato resta vuoto anche senza altri filtri, verifica che l'archivio Ruolo sia stato importato e collegato al Catasto."
      : filters.soloConAnagrafica
        ? "Non ci sono particelle con anagrafica per i filtri correnti. Disattiva il filtro se vuoi vedere anche le particelle senza anagrafica collegata."
        : "Non ci sono particelle che corrispondono ai filtri correnti.";
}

type ParticelleSearchResultsProps = {
  items: CatParticella[];
  busy: boolean;
  columns: ColumnDef<CatParticella>[];
  emptyDescription: string;
  onRowClick: (row: CatParticella) => void;
};

export function ParticelleSearchResults({ items, busy, columns, emptyDescription, onRowClick }: ParticelleSearchResultsProps) {
  return (
    <article className="panel-card">
      {items.length === 0 ? (
        busy ? (
          <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">Caricamento…</div>
        ) : (
          <EmptyState icon={SearchIcon} title="Nessuna particella" description={emptyDescription} />
        )
      ) : (
        <DataTable data={items} columns={columns} initialPageSize={12} onRowClick={onRowClick} />
      )}
    </article>
  );
}
