"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { sendSurvey } from "@/lib/riordino-survey-api";
import type { SurveyDetail, SurveyDistrict } from "@/types/riordino-survey";
import { EMPTY_AREA_ROW, LetterAreaFields, toLetterArea } from "./letter-area";
import { CommandNote, Dialog, ErrorNote, Field, useCommand, useSurveyResource } from "./shared";

export function SurveyCreateDialog({ token, onClose }: { token: string; onClose: () => void }) {
  const router = useRouter();
  const districts = useSurveyResource<SurveyDistrict[]>(token, "/districts");
  const [rows, setRows] = useState([EMPTY_AREA_ROW]);
  const command = useCommand();

  function create(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void command.run(async () => {
      const letterArea = toLetterArea(rows);
      if (!letterArea) throw new Error("Per ogni riga scrivi sia il comune sia i fogli.");
      const survey = await sendSurvey<SurveyDetail>(token, "POST", "", {
        title: String(form.get("title")).trim(), district_code: form.get("district_code"), letter_area: letterArea,
      });
      router.push(`/riordino/indagini/${survey.id}`);
    });
  }

  return (
    <Dialog title="Nuova indagine" onClose={onClose}>
      <form aria-label="Nuova indagine" className="space-y-5" onSubmit={create}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Titolo">
            <input name="title" className="form-control" required maxLength={200} placeholder="Es. Indagine distretto 28" />
          </Field>
          <Field label="Distretto">
            <select name="district_code" className="form-control" required defaultValue="">
              <option value="">{districts.data ? "Scegli il distretto" : "Caricamento distretti..."}</option>
              {districts.data?.map((district) => (
                <option key={district.code} value={district.code}>{district.code}{district.name ? ` · ${district.name}` : ""} ({district.parcel_count} particelle)</option>
              ))}
            </select>
          </Field>
        </div>
        <ErrorNote error={districts.error} />
        <LetterAreaFields rows={rows} onChange={setRows} />
        <CommandNote command={command} />
        {command.busy ? <p role="status" className="text-sm text-gray-600">Sto raccogliendo i proprietari dal catasto: può servire mezzo minuto.</p> : null}
        <button type="submit" className="btn-primary" disabled={command.busy}>Crea indagine</button>
      </form>
    </Dialog>
  );
}
