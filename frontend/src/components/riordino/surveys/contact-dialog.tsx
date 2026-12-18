"use client";

import { useCallback, useState } from "react";

import { openSurveyPdf, readSurveyFile, sendSurvey } from "@/lib/riordino-survey-api";
import type { SurveyContactDetail, SurveyContactInput, SurveyDetail, SurveyParcel } from "@/types/riordino-survey";
import { ContactForm, contactValues } from "./contact-form";
import { ContactBadges } from "./contact-list";
import { DeclarationForm } from "./declaration-form";
import { CommandNote, Dialog, ErrorNote, Tabs, useCommand, useSurveyResource, type Access } from "./shared";

const VIEWS = [["dati", "Dati"], ["particelle", "Particelle"], ["dichiarazione", "Dichiarazione"]] as const;
export type ContactView = (typeof VIEWS)[number][0];

const HEAD = ["Comune", "Foglio", "Particella", "Sub", "Maglia", "Lotto", "Superficie", "Nella lettera"];

function ParcelTable({ parcels }: { parcels: SurveyParcel[] }) {
  if (parcels.length === 0) return <p className="text-sm text-gray-500">Nessuna particella nel distretto.</p>;
  return (
    <div className="overflow-x-auto">
      <table aria-label="Particelle" className="data-table">
        <thead><tr>{HEAD.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>
          {parcels.map((parcel) => (
            <tr key={parcel.id}>
              <td>{parcel.comune}{parcel.sezione ? ` sez. ${parcel.sezione}` : ""}</td>
              <td>{parcel.foglio}</td>
              <td>{parcel.particella}</td>
              <td>{parcel.sub ?? "—"}</td>
              <td>{parcel.maglia ?? "—"}</td>
              <td>{parcel.lotto ?? "—"}</td>
              <td>{parcel.area_sqm === null ? "—" : `${parcel.area_sqm.toLocaleString("it-IT")} mq`}</td>
              <td>{parcel.in_letter_area ? "Sì" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Props = { access: Access; survey: SurveyDetail; contactId: string; initialView: ContactView; onChanged: () => void; onClose: () => void };

/** Forms with text not saved yet: closing asks once before throwing it away. */
function useUnsaved(onClose: () => void) {
  const [unsaved, setUnsaved] = useState<ContactView[]>([]);
  const [warned, setWarned] = useState(false);
  const close = useCallback(() => {
    if (unsaved.length > 0 && !warned) setWarned(true);
    else onClose();
  }, [unsaved, warned, onClose]);
  return {
    close,
    warning: warned && unsaved.length > 0 ? "Modifiche non salvate: premi di nuovo Chiudi per perderle." : null,
    touch: (view: ContactView) => setUnsaved((current) => [...current, view]),
    saved: (view: ContactView) => { setUnsaved((current) => current.filter((item) => item !== view)); setWarned(false); },
  };
}

function ContactData({ access, path, contact, onSaved }: { access: Access; path: string; contact: SurveyContactDetail; onSaved: () => void }) {
  const command = useCommand();
  // The tax code identifies the person: it travels only when it was really corrected.
  const save = ({ tax_code: taxCode, ...values }: SurveyContactInput) => void command.run(async () => {
    await sendSurvey(access.token, "PATCH", path, taxCode === contact.tax_code ? values : { ...values, tax_code: taxCode });
    onSaved();
    return "Dati salvati.";
  });
  return (
    <div className="space-y-3">
      <ContactForm label="Dati della persona" initial={contactValues(contact)} submit="Salva" busy={command.busy} readOnly={!access.canManage} onSubmit={save} />
      <CommandNote command={command} />
    </div>
  );
}

function ContactContent({ access, survey, contact, view, path, unsaved, onReload }: {
  access: Access; survey: SurveyDetail; contact: SurveyContactDetail; view: ContactView; path: string; unsaved: ReturnType<typeof useUnsaved>; onReload: () => void;
}) {
  const saved = (which: ContactView) => () => { unsaved.saved(which); onReload(); };
  return (
    <>
      <ContactBadges contact={contact} />
      <div hidden={view !== "dati"} onChange={() => unsaved.touch("dati")}><ContactData access={access} path={path} contact={contact} onSaved={saved("dati")} /></div>
      <div hidden={view !== "particelle"}><ParcelTable parcels={contact.parcels} /></div>
      <div hidden={view !== "dichiarazione"} onChange={() => unsaved.touch("dichiarazione")}>
        <DeclarationForm access={access} config={survey.declaration_config} path={path} contact={contact} onSaved={saved("dichiarazione")} onUploaded={onReload} />
      </div>
    </>
  );
}

export function ContactDialog({ access, survey, contactId, initialView, onChanged, onClose }: Props) {
  const path = `/${survey.id}/contacts/${contactId}`;
  const [view, setView] = useState<ContactView>(initialView);
  const [revision, setRevision] = useState(0);
  const unsaved = useUnsaved(onClose);
  const letter = useCommand();
  const { data: contact, error } = useSurveyResource<SurveyContactDetail>(access.token, path, revision);
  const reload = () => { setRevision((current) => current + 1); onChanged(); };
  const preview = () => void letter.run(() => openSurveyPdf(() => readSurveyFile(access.token, `/${survey.id}/letter.pdf?contact_id=${contactId}`), "lettera.pdf"));
  return (
    <Dialog
      title={contact?.display_name ?? "Persona"}
      subtitle={contact?.tax_code}
      warning={unsaved.warning}
      actions={<button type="button" className="btn-secondary" disabled={letter.busy} onClick={preview}>Vedi la lettera</button>}
      onClose={unsaved.close}
    >
      <Tabs label="Parti della persona" tabs={VIEWS} current={view} onChange={setView} />
      <ErrorNote error={error ?? letter.error} />
      {contact ? <ContactContent access={access} survey={survey} contact={contact} view={view} path={path} unsaved={unsaved} onReload={reload} /> : null}
      {contact || error ? null : <p role="status" className="text-sm text-gray-500">Caricamento persona...</p>}
    </Dialog>
  );
}
