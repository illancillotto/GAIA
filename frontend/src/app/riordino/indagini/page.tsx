"use client";

import { RiordinoModulePage } from "@/components/riordino/module-page";
import { SurveyAccess } from "@/components/riordino/surveys/shared";
import { SurveyList } from "@/components/riordino/surveys/survey-list";

export default function RiordinoIndaginiPage() {
  return (
    <RiordinoModulePage
      title="Indagini"
      description="Chi convocare, le lettere spedite e le dichiarazioni firmate in ufficio."
      breadcrumb="Indagini"
      requiredSection="riordino.indagini"
    >
      <SurveyAccess>{(access) => <SurveyList access={access} />}</SurveyAccess>
    </RiordinoModulePage>
  );
}
