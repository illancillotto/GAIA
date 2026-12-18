"use client";

import Link from "next/link";
import { useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { ClipboardIcon } from "@/components/ui/icons";
import type { SurveySummary } from "@/types/riordino-survey";
import { ErrorNote, useSurveyResource, type Access } from "./shared";
import { SurveyCreateDialog } from "./survey-create";

export function districtLabel({ district_code: code, district_name: name }: Pick<SurveySummary, "district_code" | "district_name">): string {
  return `Distretto ${code}${name ? ` · ${name}` : ""}`;
}

export function SurveyFigures({ survey }: { survey: SurveySummary }) {
  const figures = [
    ["Persone", survey.contacts_total],
    ["Da convocare", survey.selected_total],
    ["Lettere spedite", survey.letters_sent],
    ["Dichiarazioni firmate", survey.declarations_signed],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {figures.map(([label, value]) => (
        <div key={label} className="rounded-2xl bg-gray-50 p-3">
          <dt className="text-xs text-gray-500">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold text-gray-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SurveyCard({ survey }: { survey: SurveySummary }) {
  return (
    <li>
      <Link href={`/riordino/indagini/${survey.id}`} className="block space-y-4 rounded-[28px] border border-[#d8dfd3] bg-white p-5 shadow-panel transition hover:border-[#1D4E35]">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{survey.title}</h3>
          <p className="text-sm text-gray-500">{districtLabel(survey)}</p>
        </div>
        <SurveyFigures survey={survey} />
      </Link>
    </li>
  );
}

function Surveys({ surveys, query }: { surveys: SurveySummary[]; query: string }) {
  if (surveys.length === 0) return <EmptyState icon={ClipboardIcon} title="Nessuna indagine" description="Crea la prima indagine scegliendo il distretto irriguo." />;
  const term = query.trim().toLowerCase();
  const found = surveys.filter((survey) => `${survey.title} ${districtLabel(survey)}`.toLowerCase().includes(term));
  if (found.length === 0) return <p className="text-sm text-gray-500">Nessuna indagine trovata.</p>;
  return <ul className="space-y-4">{found.map((survey) => <SurveyCard key={survey.id} survey={survey} />)}</ul>;
}

export function SurveyList({ access }: { access: Access }) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const { data, error } = useSurveyResource<SurveySummary[]>(access.token, "");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" aria-label="Cerca indagine" placeholder="Cerca per titolo o distretto" className="form-control max-w-md" value={query} onChange={(event) => setQuery(event.target.value)} />
        {access.canManage ? <button type="button" className="btn-primary ml-auto" onClick={() => setCreating(true)}>Nuova indagine</button> : null}
      </div>
      <ErrorNote error={error} />
      {data ? <Surveys surveys={data} query={query} /> : null}
      {!data && !error ? <p role="status" className="text-sm text-gray-500">Caricamento indagini...</p> : null}
      {creating ? <SurveyCreateDialog token={access.token} onClose={() => setCreating(false)} /> : null}
    </div>
  );
}
