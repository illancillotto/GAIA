"use client";

import { RegisteredMailSearchAccess } from "@/components/riordino/registered-mails/registered-mail-search";
import { RiordinoModulePage } from "@/components/riordino/module-page";

export default function RiordinoRaccomandatePage() {
  return (
    <RiordinoModulePage
      title="Raccomandate Riordino"
      description="Ricerca delle raccomandate del Riordino fondiario e collegamento dei destinatari all'anagrafica."
      breadcrumb="Raccomandate"
      requiredSection="riordino.raccomandate"
    >
      <RegisteredMailSearchAccess />
    </RiordinoModulePage>
  );
}
