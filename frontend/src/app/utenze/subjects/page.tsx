"use client";

import { UtenzeModulePage } from "@/components/utenze/utenze-module-page";
import { UtenzeSubjectsSection } from "@/components/utenze/utenze-subjects-section";

function renderContributorList({ token }: { token: string }) {
  return <UtenzeSubjectsSection token={token} />;
}

export default function UtenzeSubjectsPage() {
  return (
    <UtenzeModulePage
      title="Elenco contribuenti"
      description="Cerca una persona o un'azienda e apri la sua scheda."
      breadcrumb="Elenco contribuenti"
    >
      {renderContributorList}
    </UtenzeModulePage>
  );
}
