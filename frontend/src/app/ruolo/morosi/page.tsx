"use client";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { DebtorsAccess } from "@/components/ruolo/morosi/workspace";

export default function RuoloMorosiPage() {
  return (
    <RuoloModulePage
      title="Avvisi morosi"
      description="Contribuenti con avvisi scaduti e non pagati, con gli atti già inviati."
      breadcrumb="Avvisi morosi"
      requiredSection="ruolo.tributi.view"
    >
      <DebtorsAccess />
    </RuoloModulePage>
  );
}
