"use client";

import { useParams } from "next/navigation";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { DebtorsAccess } from "@/components/ruolo/morosi/workspace";

export default function RuoloMorosoPage() {
  const { subjectId } = useParams<{ subjectId: string }>();
  return (
    <RuoloModulePage
      title="Contribuente moroso"
      description="Avvisi scaduti e non pagati del contribuente, con gli atti già inviati."
      breadcrumb="Avvisi morosi"
      requiredSection="ruolo.tributi.view"
    >
      <DebtorsAccess subjectId={subjectId} />
    </RuoloModulePage>
  );
}
