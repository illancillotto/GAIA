"use client";

import { useParams } from "next/navigation";
import { useState } from "react";

import { RiordinoModulePage } from "@/components/riordino/module-page";
import { SurveyAccess } from "@/components/riordino/surveys/shared";
import { districtLabel } from "@/components/riordino/surveys/survey-list";
import { SurveyWorkspace } from "@/components/riordino/surveys/survey-workspace";
import type { SurveyDetail } from "@/types/riordino-survey";

export default function RiordinoIndaginePage() {
  const { id } = useParams<{ id: string }>();
  const [survey, setSurvey] = useState<SurveyDetail | null>(null);
  return (
    <RiordinoModulePage
      title={survey?.title ?? "Indagine"}
      description={survey ? districtLabel(survey) : "Persone, lettera di convocazione e dichiarazioni."}
      breadcrumb="Indagini"
      requiredSection="riordino.indagini"
    >
      <SurveyAccess>{(access) => <SurveyWorkspace access={access} surveyId={id} onLoaded={setSurvey} />}</SurveyAccess>
    </RiordinoModulePage>
  );
}
