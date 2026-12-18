"use client";

import { useEffect, useState } from "react";

import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import { readSurvey, sendSurvey } from "@/lib/riordino-survey-api";
import type { SurveyContactPage, SurveyDetail, SurveyPosteAccount } from "@/types/riordino-survey";
import type { PosteDispatchLotDetail, PosteDispatchLotList, PosteDispatchLotSummary } from "@/types/ruolo-poste-dispatch";
import { PosteLot } from "./poste-lot";
import { letterCounts } from "./poste-labels";
import { CommandNote, errorMessage, ErrorNote, Field, Panel, useCommand, useSurveyResource } from "./shared";
import type { SurveyTabProps } from "./survey-workspace";

const LETTERS_PER_LOT = 50;
const PEOPLE_PER_PAGE = 200;

/** Null while the letters are still being counted. */
function letters(count: number | null): string {
  if (count === null) return "lettere";
  return count === 1 ? "1 lettera" : `${count} lettere`;
}

/**
 * Letters the server would prepare now. Counted on the people and not on the lots: someone
 * can be taken off the list after the letter was prepared, and the two totals would differ.
 */
async function countLetters(token: string, surveyId: string): Promise<number> {
  let count = 0;
  for (let page = 1, read = 0, total = 1; read < total; page += 1) {
    const { items, total: found } = await readSurvey<SurveyContactPage>(token, `/${surveyId}/contacts?filter=selected&page=${page}&page_size=${PEOPLE_PER_PAGE}`);
    count += items.filter((contact) => contact.letter_status === null && contact.address_complete && !contact.deceased).length;
    read += items.length;
    total = items.length > 0 ? found : read;
  }
  return count;
}

function useRemainingLetters(token: string, surveyId: string, revision: number) {
  const [state, setState] = useState<{ count: number | null; error: string | null }>({ count: null, error: null });
  useEffect(() => {
    let active = true;
    const update = (next: typeof state) => { if (active) setState(next); };
    countLetters(token, surveyId).then(
      (count) => update({ count, error: null }),
      (failure: unknown) => update({ count: null, error: errorMessage(failure) }),
    );
    return () => { active = false; };
  }, [token, surveyId, revision]);
  return state;
}

/** Why the letters cannot be prepared yet, in the order the office would fix it. */
function blocker(survey: SurveyDetail, unsaved: boolean, remaining: number | null): string | null {
  if (unsaved) return "Salva prima le modifiche alla lettera.";
  if (!survey.letter_config.protocol_number || !survey.letter_config.protocol_date) return "Prima scrivi e salva numero e data di protocollo.";
  return remaining === 0 ? "Nessuna lettera da preparare: scegli chi convocare nella scheda Persone." : null;
}

/** With several accounts the operator must choose: the letters leave from that one. */
function accountInUse(accounts: SurveyPosteAccount[], chosen: string): SurveyPosteAccount | undefined {
  return accounts.length === 1 ? accounts[0] : accounts.find((item) => String(item.id) === chosen);
}

type AccountProps = { accounts: SurveyPosteAccount[] | null; account: SurveyPosteAccount | undefined; onChange: (id: string) => void };

function AccountField({ accounts, account, onChange }: AccountProps) {
  if (accounts?.length === 0) return <p className="text-sm text-amber-800">Nessun account Poste attivo in GAIA.</p>;
  return (
    <Field label="Account Poste da cui partono">
      <select className="form-control" value={account?.id ?? ""} onChange={(event) => onChange(event.target.value)}>
        <option value="">Scegli l&apos;account</option>
        {accounts?.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.username}</option>)}
      </select>
    </Field>
  );
}

function LetterTotal({ count }: { count: number | null }) {
  const groups = Math.ceil((count ?? 0) / LETTERS_PER_LOT);
  return <p className="text-sm text-gray-800">Da preparare: <strong>{letters(count)}</strong>{groups > 1 ? `, divise in ${groups} gruppi` : ""}. Spedizione: Lettera Online.</p>;
}

type PrepareProps = { token: string; survey: SurveyDetail; unsaved: boolean; revision: number; onCreated: (lots: PosteDispatchLotDetail[]) => void };

function PrepareLetters({ token, survey, unsaved, revision, onCreated }: PrepareProps) {
  const { data: accounts, error } = useSurveyResource<SurveyPosteAccount[]>(token, `/${survey.id}/poste/accounts`);
  const remaining = useRemainingLetters(token, survey.id, revision);
  const [chosen, setChosen] = useState("");
  const [asking, setAsking] = useState(false);
  const command = useCommand();
  const account = accountInUse(accounts ?? [], chosen);
  const reason = blocker(survey, unsaved, remaining.count);

  const prepare = (credentialId: number) => void command.run(async () => {
    const lots = await sendSurvey<PosteDispatchLotDetail[]>(token, "POST", `/${survey.id}/poste/lots`, { credential_id: credentialId });
    onCreated(lots);
    return `${letters(lots.reduce((sum, lot) => sum + lot.items.length, 0))} in preparazione. GAIA sta controllando gli indirizzi.`;
  });

  return (
    <div className="space-y-3 rounded-2xl bg-gray-50 p-4">
      <LetterTotal count={remaining.count} />
      <div className="grid items-end gap-3 md:grid-cols-[1fr,auto]">
        <AccountField accounts={accounts} account={account} onChange={setChosen} />
        <button type="button" className="btn-primary" disabled={command.busy || !account || !remaining.count || reason !== null} onClick={() => setAsking(true)}>{command.busy ? "Preparazione..." : "Prepara su Poste"}</button>
      </div>
      {reason ? <p className="text-sm text-amber-800">{reason}</p> : null}
      <ErrorNote error={error ?? remaining.error} />
      <CommandNote command={command} />
      {account ? (
        <RiordinoConfirmDialog
          open={asking}
          title={`Preparare ${letters(remaining.count)}?`}
          description={`Partiranno dall'account ${account.label} (${account.username}). Adesso non viene spedito nulla: INVIA lo premerai tu sul sito di Poste. Chi ha l'indirizzo incompleto o è deceduto resta fuori.`}
          confirmLabel="Prepara"
          onCancel={() => setAsking(false)}
          onConfirm={() => { setAsking(false); prepare(account.id); }}
        />
      ) : null}
    </div>
  );
}

function LotList({ lots, opened, onOpen }: { lots: PosteDispatchLotSummary[]; opened: string | null; onOpen: (id: string | null) => void }) {
  if (lots.length === 0) return <p className="text-sm text-gray-500">Nessuna lettera preparata finora.</p>;
  return (
    <ul className="space-y-2">
      {lots.map((lot) => (
        <li key={lot.id}>
          <button type="button" aria-expanded={lot.id === opened} className={`w-full rounded-2xl border p-3 text-left ${lot.id === opened ? "border-[#1D4E35] bg-[#eef7ef]" : "border-gray-200 hover:bg-gray-50"}`} onClick={() => onOpen(lot.id === opened ? null : lot.id)}>
            <span className="font-medium text-gray-900">{lot.title}</span>
            <span className="block text-sm text-gray-500">{letterCounts(lot.counts)} · account {lot.poste_username}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

type Props = SurveyTabProps & { unsaved: boolean };

export function PosteSection({ access, survey, revision, unsaved, onChanged }: Props) {
  const { token, canManage } = access;
  const path = `/${survey.id}/poste/lots`;
  const { data, error } = useSurveyResource<PosteDispatchLotList>(token, path, revision);
  const [opened, setOpened] = useState<string | null>(null);
  const created = (lots: PosteDispatchLotDetail[]) => { setOpened(lots[0].id); onChanged(); };
  return (
    <Panel title="Spedizione con Poste">
      <p className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">GAIA controlla gli indirizzi e carica le bozze. <strong>INVIA lo premi tu, a mano, sul sito di Poste</strong>: finché non lo fai non parte nessuna lettera.</p>
      <ErrorNote error={error} />
      {data && canManage ? <PrepareLetters token={token} survey={survey} unsaved={unsaved} revision={revision} onCreated={created} /> : null}
      {data ? <LotList lots={data.items} opened={opened} onOpen={setOpened} /> : null}
      {data || error ? null : <p role="status" className="text-sm text-gray-500">Caricamento spedizioni...</p>}
      {opened ? <PosteLot key={opened} access={access} path={`${path}/${opened}`} revision={revision} onChanged={onChanged} /> : null}
    </Panel>
  );
}
