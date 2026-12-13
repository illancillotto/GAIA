"use client";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { CreaAvvisoAccess } from "@/components/ruolo/crea-avviso/workspace";

export default function RuoloCreaAvvisoPage() {
  return (
    <RuoloModulePage
      title="Crea avviso"
      description="Nuovo avviso per un contribuente: particelle, calcolo degli importi, bozza ed emissione."
      breadcrumb="Crea avviso"
      requiredSection="ruolo.tributi.view"
    >
      <CreaAvvisoAccess />
    </RuoloModulePage>
  );
}
