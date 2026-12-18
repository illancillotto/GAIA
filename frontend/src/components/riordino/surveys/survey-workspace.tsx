"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { SurveyDetail } from "@/types/riordino-survey";
import { ContactsTab } from "./contacts-tab";
import { DeclarationsTab } from "./declarations-tab";
import { LetterTab } from "./letter-tab";
import { ErrorNote, Tabs, useSurveyResource, type Access } from "./shared";
import { SurveyFigures } from "./survey-list";

const TABS = [["persone", "Persone"], ["lettera", "Lettera"], ["dichiarazioni", "Dichiarazioni"]] as const;
type TabKey = (typeof TABS)[number][0];
const CONTENT = { persone: ContactsTab, lettera: LetterTab, dichiarazioni: DeclarationsTab };

/** What every tab receives; onChanged reloads the figures and the lists of all of them. */
export type SurveyTabProps = { access: Access; survey: SurveyDetail; revision: number; onChanged: () => void };

/** The page owns the title: onLoaded tells it which survey is open. */
export function SurveyWorkspace({ access, surveyId, onLoaded }: { access: Access; surveyId: string; onLoaded: (survey: SurveyDetail) => void }) {
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<TabKey>("persone");
  // A tab already opened stays on the page: what was being written is not lost.
  const [opened, setOpened] = useState<TabKey[]>(["persone"]);
  const { data: survey, error } = useSurveyResource<SurveyDetail>(access.token, `/${surveyId}`, revision);
  const refresh = useCallback(() => setRevision((current) => current + 1), []);
  useEffect(() => { if (survey) onLoaded(survey); }, [survey, onLoaded]);
  if (!survey) return error ? <ErrorNote error={error} /> : <p role="status" className="text-sm text-gray-500">Caricamento indagine...</p>;

  function open(next: TabKey): void {
    setTab(next);
    setOpened((current) => [...new Set([...current, next])]);
  }

  return (
    <div className="space-y-5">
      <Link href="/riordino/indagini" className="text-sm text-[#1D4E35] underline">Tutte le indagini</Link>
      <SurveyFigures survey={survey} />
      <Tabs label="Parti dell'indagine" tabs={TABS} current={tab} onChange={open} />
      {opened.map((key) => {
        const Content = CONTENT[key];
        return <div key={key} hidden={key !== tab}><Content access={access} survey={survey} revision={revision} onChanged={refresh} /></div>;
      })}
    </div>
  );
}
