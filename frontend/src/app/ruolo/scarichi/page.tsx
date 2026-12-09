"use client";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { ScarichiAccess } from "@/components/ruolo/scarichi/workspace";

export default function RuoloScarichiPage() {
  return (
    <RuoloModulePage
      title="Scarichi — Riparti e avvisi"
      description="Riparto dei contributi di scarico per annualità, posizioni pluriennali e bozze di avviso."
      breadcrumb="Scarichi"
      requiredSection="ruolo.scarichi.view"
    >
      <ScarichiAccess />
    </RuoloModulePage>
  );
}
