"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";

import { CatastoPage } from "@/components/catasto/catasto-page";
import { AlertBanner } from "@/components/ui/alert-banner";

import { useParticellaDetailColumns } from "./particella-detail-columns";
import { particellaReference } from "./particella-detail-helpers";
import { AnomaliePanel, HistoryPanel, SubjectQuickView, UtenzePanel } from "./particella-related-sections";
import { ConsorzioPanel, ParticellaSummaryPanel } from "./particella-summary-sections";
import { ParticellaVisuraSection } from "./particella-visura-panel";
import { useParticellaDetailController } from "./use-particella-detail-controller";

function EmbeddedBackButton() {
  const router = useRouter();
  const searchParams = useSearchParams();
  if (searchParams.get("embedded") !== "1") return null;

  return (
    <div className="flex justify-start">
      <button type="button" className="btn-secondary" onClick={() => router.back()}>
        Indietro
      </button>
    </div>
  );
}

function ParticellaSectionLinks() {
  const sections = [
    ["catasto-consortile", "Catasto consortile"],
    ["utenze", "Utenze"],
    ["anomalie", "Anomalie"],
    ["storico", "Storico"],
  ];
  return (
    <nav aria-label="Sezioni della particella" className="flex flex-wrap gap-x-2 border-b border-stone-200">
      {sections.map(([id, label]) => (
        <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-t-lg px-3 text-sm font-medium text-[#1D4E35] hover:bg-[#e8f1ea] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800">
          {label}
        </a>
      ))}
    </nav>
  );
}

function ParcelSummary({ controller, reference }: {
  controller: ReturnType<typeof useParticellaDetailController>;
  reference: string;
}) {
  return (
    <ParticellaVisuraSection>
      <ParticellaSummaryPanel
        item={controller.item}
        isLoading={controller.isLoading}
        reference={reference}
        syncBusy={controller.syncBusy}
        syncMessage={controller.syncMessage}
        onSync={controller.syncParticella}
      />
    </ParticellaVisuraSection>
  );
}

export default function CatastoParticellaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const controller = useParticellaDetailController(id);
  const columns = useParticellaDetailColumns({
    capacitasLinkBusy: controller.capacitasLinkBusy,
    consorzio: controller.consorzio,
    subjectLookupBusyId: controller.subjectLookupBusyId,
    onOpenCertificato: controller.openCapacitasCertificato,
    onOpenSubject: controller.openSubjectQuickView,
    onUpdateAnomalia: controller.updateAnomalia,
  });
  const reference = particellaReference(controller.item);

  return (
    <CatastoPage
      title={reference}
      description="Dati catastali, utenze e storico della particella."
      breadcrumbItems={[{ label: "Catasto", href: "/catasto" }, { label: "Particelle", href: "/catasto/particelle" }, { label: "Dettaglio" }]}
      requiredModule="catasto"
      hideContentHeader
    >
      <EmbeddedBackButton />
      {controller.error ? <AlertBanner variant="danger" title="Errore caricamento">{controller.error}</AlertBanner> : null}
      <ParcelSummary key={id} controller={controller} reference={reference} />
      <ParticellaSectionLinks />
      <ConsorzioPanel consorzio={controller.consorzio} isLoading={controller.isLoading} columns={columns.occupancies} />
      <UtenzePanel
        anno={controller.anno}
        capacitasLinkError={controller.capacitasLinkError}
        columns={columns.utenze}
        isLoading={controller.isLoading}
        subjectLookupError={controller.subjectLookupError}
        utenze={controller.utenze}
        onAnnoChange={controller.setAnno}
      />
      <AnomaliePanel anomalie={controller.anomalie} columns={columns.anomalie} isLoading={controller.isLoading} />
      <HistoryPanel columns={columns.history} history={controller.history} isLoading={controller.isLoading} />
      <SubjectQuickView selectedSubjectId={controller.selectedSubjectId} utenze={controller.utenze} onClose={() => controller.setSelectedSubjectId(null)} />
    </CatastoPage>
  );
}
