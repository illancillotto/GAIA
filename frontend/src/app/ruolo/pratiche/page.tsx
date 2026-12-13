"use client";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { PraticheAccess } from "@/components/ruolo/pratiche/workspace";

export default function RuoloPratichePage() {
  return (
    <RuoloModulePage
      title="Pratiche e rateizzazioni"
      description="Calcolo delle somme dovute, rateizzazione e documenti per il contribuente."
      breadcrumb="Pratiche e rateizzazioni"
      requiredSection="ruolo.tributi.view"
    >
      <PraticheAccess />
    </RuoloModulePage>
  );
}
