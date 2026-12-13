import {
  ModuleWorkspaceHero,
  ModuleWorkspaceMiniStat,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { DocumentIcon } from "@/components/ui/icons";
import {
  costSourceText,
  formatConsumption,
  formatEuro,
  warningTone,
  type YearSummary,
} from "./utenze-meter-readings-format";

type Props = {
  latestYear: YearSummary;
  totalYears: number;
  totalReadings: number;
  totalWarnings: number;
};

export function UtenzeMeterReadingsHero({ latestYear, totalYears, totalReadings, totalWarnings }: Props) {
  return (
    <ModuleWorkspaceHero
      compact
      badge={
        <>
          <DocumentIcon className="h-3.5 w-3.5" />
          Letture
        </>
      }
      title={`Ultimo anno disponibile: ${latestYear.year}`}
      description="Cruscotto storico annuale delle letture contatori collegate al soggetto, con consumo aggregato e costo economico associato quando disponibile."
      actions={
        <>
          <ModuleWorkspaceNoticeCard
            compact
            title={`Consumo ${latestYear.year}`}
            description={formatConsumption(latestYear.totalConsumption)}
            tone="success"
          />
          <ModuleWorkspaceNoticeCard
            compact
            title={`Costo associato ${latestYear.year}`}
            description={formatEuro(latestYear.associatedCost)}
            tone="warning"
          />
        </>
      }
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <ModuleWorkspaceMiniStat
          compact
          eyebrow="Ultimo anno"
          value={formatConsumption(latestYear.totalConsumption)}
          description={`${latestYear.uniquePoints} punti/contatori su ${latestYear.items.length} letture`}
          tone="success"
        />
        <ModuleWorkspaceMiniStat
          compact
          eyebrow="Costo ultimo anno"
          value={formatEuro(latestYear.associatedCost)}
          description={costSourceText(latestYear).heroDescription}
          tone="warning"
        />
        <ModuleWorkspaceMiniStat
          compact
          eyebrow="Anni storici"
          value={totalYears}
          description={`${totalReadings} letture collegate nello storico`}
        />
        <ModuleWorkspaceMiniStat
          compact
          eyebrow="Warning aperti"
          value={totalWarnings}
          description="Somma delle letture ancora in warning nello storico disponibile"
          tone={warningTone(totalWarnings)}
        />
      </div>
    </ModuleWorkspaceHero>
  );
}
