"use client";

import { useState } from "react";

import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import { downloadSurveyFile, sendSurvey } from "@/lib/riordino-survey-api";
import type { SurveyContactDetail, SurveyContactRow, SurveyRefreshResult, SurveySelectionResult } from "@/types/riordino-survey";
import { AddContactDialog } from "./add-contact";
import { ContactDialog, type ContactView } from "./contact-dialog";
import { addressLine, ContactBadges, ContactSearch, ContactTable, FILTERS, useContacts, type ContactsView } from "./contact-list";
import { CommandNote, Panel, useCommand, type Command } from "./shared";
import type { SurveyTabProps } from "./survey-workspace";

const people = (count: number) => (count === 1 ? "1 persona" : `${count} persone`);

type RowProps = { contact: SurveyContactRow; canManage: boolean; busy: boolean; onSelect: (selected: boolean) => void; onOpen: (view: ContactView) => void };

/** Who cannot receive the letter can still be taken off the list, never added to it. */
function ContactLine({ contact, canManage, busy, onSelect, onOpen }: RowProps) {
  const reachable = contact.address_complete && !contact.deceased;
  const locked = contact.letter_status !== null || (!reachable && !contact.selected_for_letter);
  return (
    <tr>
      <td>
        <input type="checkbox" className="h-5 w-5 accent-[#1D4E35]" aria-label={`Convoca ${contact.display_name}`} checked={contact.selected_for_letter} disabled={!canManage || busy || locked} onChange={(event) => onSelect(event.target.checked)} />
      </td>
      <td>
        <button type="button" className="text-left font-medium text-[#1D4E35] underline" onClick={() => onOpen("dati")}>{contact.display_name}</button>
        <p className="text-xs text-gray-500">{contact.tax_code}</p>
      </td>
      <td>{addressLine(contact)}</td>
      <td>{contact.parcels_count}</td>
      <td><ContactBadges contact={contact} /></td>
      <td><button type="button" className="btn-secondary" aria-label={`Dichiarazione di ${contact.display_name}`} onClick={() => onOpen("dichiarazione")}>Dichiarazione</button></td>
    </tr>
  );
}

type BulkProps = { view: ContactsView; busy: boolean; onSelect: (selected: boolean, body: object) => void };

/**
 * Adds or removes everybody listed. The server selects by filter and not by search text, so
 * with a search the people are named one by one, and only when they all are on the page.
 */
function BulkSelection({ view, busy, onSelect }: BulkProps) {
  const [asking, setAsking] = useState<boolean | null>(null);
  const { data, filter, q } = view;
  if (!data || data.total === 0) return null;
  const searching = q.trim() !== "";
  if (searching && data.total > data.items.length) return <p className="text-sm text-gray-500">{people(data.total)}. Per sceglierle tutte insieme restringi la ricerca.</p>;
  const body = searching ? { contact_ids: data.items.map((contact) => contact.id) } : { filter };
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
      <span>{people(data.total)} in elenco:</span>
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => setAsking(true)}>Convoca tutte</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => setAsking(false)}>Non convocare nessuna</button>
      <RiordinoConfirmDialog
        open={asking !== null}
        title={asking ? `Convocare ${people(data.total)}?` : `Togliere dalla convocazione ${people(data.total)}?`}
        description={asking ? "Restano fuori i deceduti e chi ha l'indirizzo incompleto. Nessuna lettera parte adesso." : "Riguarda le persone in elenco. Puoi sceglierle di nuovo quando vuoi."}
        onCancel={() => setAsking(null)}
        onConfirm={() => { onSelect(asking === true, body); setAsking(null); }}
      />
    </div>
  );
}

function RefreshButton({ path, token, command, onChanged }: { path: string; token: string; command: Command; onChanged: () => void }) {
  const refresh = () => void command.run(async () => {
    const result = await sendSurvey<SurveyRefreshResult>(token, "POST", `${path}/refresh`);
    onChanged();
    return result.added > 0 ? `Aggiunte ${people(result.added)} dal catasto.` : "Nessun nuovo proprietario nel catasto.";
  });
  return <button type="button" className="btn-secondary" disabled={command.busy} onClick={refresh}>Cerca nuovi proprietari nel catasto</button>;
}

export function ContactsTab({ access, survey, revision, onChanged }: SurveyTabProps) {
  const { token, canManage } = access;
  const path = `/${survey.id}`;
  const view = useContacts(token, survey.id, revision);
  const command = useCommand();
  const [opened, setOpened] = useState<{ id: string; view: ContactView } | null>(null);
  const [adding, setAdding] = useState(false);

  function select(selected: boolean, body: object): void {
    void command.run(async () => {
      const result = await sendSurvey<SurveySelectionResult>(token, "POST", `${path}/contacts/selection`, { ...body, selected });
      onChanged();
      return `In tutto ${people(result.selected_total)} da convocare.`;
    });
  }

  function added(contact: SurveyContactDetail): void {
    setAdding(false);
    setOpened({ id: contact.id, view: "dichiarazione" });
    onChanged();
  }

  const excel = () => void command.run(() => downloadSurveyFile(token, `${path}/contacts.xlsx?filter=${view.filter}`, `${survey.title}.xlsx`));
  return (
    <Panel
      title="Persone"
      actions={<>
        <button type="button" className="btn-secondary" disabled={command.busy} onClick={excel}>Scarica Excel</button>
        {canManage ? <button type="button" className="btn-primary" onClick={() => setAdding(true)}>Aggiungi persona</button> : null}
      </>}
    >
      <ContactSearch view={view} filters={FILTERS} />
      {canManage ? <BulkSelection view={view} busy={command.busy} onSelect={select} /> : null}
      <CommandNote command={command} />
      <ContactTable
        view={view}
        head={["Convoca", "Persona", "Indirizzo", "Particelle", "Situazione", "In ufficio"]}
        row={(contact) => <ContactLine key={contact.id} contact={contact} canManage={canManage} busy={command.busy} onSelect={(selected) => select(selected, { contact_ids: [contact.id] })} onOpen={(next) => setOpened({ id: contact.id, view: next })} />}
      />
      {canManage ? <RefreshButton path={path} token={token} command={command} onChanged={onChanged} /> : null}
      {adding ? <AddContactDialog token={token} surveyId={survey.id} onClose={() => setAdding(false)} onAdded={added} /> : null}
      {opened ? <ContactDialog access={access} survey={survey} contactId={opened.id} initialView={opened.view} onChanged={onChanged} onClose={() => setOpened(null)} /> : null}
    </Panel>
  );
}
