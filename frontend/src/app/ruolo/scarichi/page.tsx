"use client";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { ScarichiAccess } from "@/components/ruolo/scarichi/workspace";

export default function RuoloScarichiPage() {
  return (
    <RuoloModulePage
      title="Scarichi — Riparti e avvisi"
      description="Gli avvisi degli scarichi da inviare e quelli già inviati."
      breadcrumb="Scarichi"
      requiredSection="ruolo.scarichi.view"
    >
      <ScarichiAccess />
    </RuoloModulePage>
  );
}
