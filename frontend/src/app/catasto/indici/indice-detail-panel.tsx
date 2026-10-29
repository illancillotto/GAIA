import { AlertBanner } from "@/components/ui/alert-banner";
import { MetricCard } from "@/components/ui/metric-card";
import type { CatIndiceGroupSummary } from "@/types/catasto";

import { formatEuro, formatHa, formatInteger, formatPercent } from "./indici-format";

export type IndiceDerivedStats = {
  euroPerHa: number | null;
  haPerParticellaRuolo: number | null;
  anagraficaCoverage: number | null;
  roleToReferenceCoverage: number | null;
};

function ruoloMetricTexts(selectedGroup: CatIndiceGroupSummary | null) {
  if (selectedGroup?.ruolo_metrics_reliable) {
    return {
      superficieValue: `${formatHa(selectedGroup.superficie_irrigata_ha)} ha`,
      superficieSub: "Somma dalle righe ruolo collegate",
      importoValue: formatEuro(selectedGroup.importo_ruolo),
      importoSub: `Manut. ${formatEuro(selectedGroup.importo_ruolo_manutenzione)} · Irrig. ${formatEuro(selectedGroup.importo_ruolo_irrigazione)} · Ist. ${formatEuro(selectedGroup.importo_ruolo_istituzionale)}`,
      euroPerHaSub: "Importo ruolo medio per ettaro irrigato",
      haPerParticellaSub: `Media sulle ${formatInteger(selectedGroup.ruolo_particelle_count)} particelle con ruolo`,
      roleToReferenceSub: "Rapporto tra ettari irrigati e quadro di riferimento distretti",
    };
  }
  return {
    superficieValue: "Dato non affidabile",
    superficieSub: "Valore sospeso: dataset ruolo 2025 incoerente",
    importoValue: "Dato non affidabile",
    importoSub: "Dipende dalle righe ruolo non affidabili",
    euroPerHaSub: "Non calcolabile su dataset ruolo non affidabile",
    haPerParticellaSub: `Dato sospeso su ${formatInteger(selectedGroup?.ruolo_metrics_invalid_count ?? 0)} righe incoerenti`,
    roleToReferenceSub: "Non calcolabile su dataset ruolo non affidabile",
  };
}

export function IndiceDetailPanel({
  selectedGroup,
  selectedDerivedStats,
}: {
  selectedGroup: CatIndiceGroupSummary | null;
  selectedDerivedStats: IndiceDerivedStats;
}) {
  // selectedDerivedStats is all-null unless the group has reliable ruolo metrics.
  const ruoloTexts = ruoloMetricTexts(selectedGroup);

  return (
    <article className="panel-card">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5f7d68]">Dettaglio selezione</p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{selectedGroup?.indice_label ?? "Indice"}</h2>
      <p className="mt-2 text-sm text-slate-500">Riepilogo del blocco selezionato con superfici irrigate, importi ruolo e indicatori derivati.</p>
      {selectedGroup && !selectedGroup.ruolo_metrics_reliable ? (
        <AlertBanner variant="warning" title="Dati ruolo non affidabili">
          {selectedGroup.ruolo_metrics_warning ?? "Le superfici irrigate e gli importi ruolo di questo indice sono temporaneamente sospesi per incoerenze nel dataset sorgente."}
        </AlertBanner>
      ) : null}
      {selectedGroup?.indice_key === "non_classificato" ? (
        <AlertBanner variant="info" title="Cosa contiene questo blocco">
          Particelle fuori dal quadro dei 37 distretti irrigui: aree FD (fuori distretto: servite dai sistemi irrigui ma non incluse in un
          distretto, tributo non dovuto formalmente), canali adduttori e codici legacy. Le particelle a ruolo presenti qui sono casi da
          verificare: potrebbero richiedere riclassificazione del distretto o correzione del dato sorgente.
        </AlertBanner>
      ) : null}

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <MetricCard label="Particelle" value={selectedGroup?.particelle_count ?? 0} sub="Particelle correnti nell'indice" />
        <MetricCard
          label="Sup. irrigata"
          value={ruoloTexts.superficieValue}
          sub={ruoloTexts.superficieSub}
        />
        <MetricCard
          label="Importo ruolo"
          value={ruoloTexts.importoValue}
          sub={ruoloTexts.importoSub}
        />
        <MetricCard label="Ha riferimento" value={selectedGroup?.hectares_reference_total ? `${formatHa(selectedGroup.hectares_reference_total)} ha` : "—"} sub="Valore dal quadro distretti fornito" />
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <MetricCard
          label="EUR / ha medio"
          value={selectedDerivedStats.euroPerHa != null ? formatEuro(selectedDerivedStats.euroPerHa) : "—"}
          sub={ruoloTexts.euroPerHaSub}
        />
        <MetricCard
          label="Ha / particella"
          value={selectedDerivedStats.haPerParticellaRuolo != null ? `${formatHa(selectedDerivedStats.haPerParticellaRuolo)} ha` : "—"}
          sub={ruoloTexts.haPerParticellaSub}
        />
        <MetricCard
          label="Copertura anagrafica"
          value={formatPercent(selectedDerivedStats.anagraficaCoverage)}
          sub={`${formatInteger(selectedGroup?.particelle_con_anagrafica_count ?? 0)} particelle con anagrafica collegata`}
        />
        <MetricCard
          label="Ha ruolo / riferimento"
          value={formatPercent(selectedDerivedStats.roleToReferenceCoverage)}
          sub={ruoloTexts.roleToReferenceSub}
        />
      </div>
    </article>
  );
}
