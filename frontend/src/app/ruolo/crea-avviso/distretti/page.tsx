"use client";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { DistrictChangesAccess } from "@/components/ruolo/crea-avviso/district-changes";

export default function RuoloCambiDistrettoPage() {
  return (
    <RuoloModulePage
      title="Cambi di distretto"
      description="Particelle che nei ruoli cambiano distretto: l'ufficio conferma o scarta il cambio."
      breadcrumb="Cambi di distretto"
      requiredSection="ruolo.tributi.view"
    >
      <DistrictChangesAccess />
    </RuoloModulePage>
  );
}
