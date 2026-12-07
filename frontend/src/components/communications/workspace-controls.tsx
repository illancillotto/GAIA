"use client";

import { EditNoticeLink } from "@/components/ruolo/solleciti/edit-notice-link";
import { PAYMENT_BADGES, PaymentStatusBadges } from "@/components/ruolo/payment-status-badges";
import { MessageBodyEditor } from "./message-body-editor";
import { EligibilityOverrideAction } from "./eligibility-override";
import { SourcePreviewActions } from "./source-preview-actions";
import { useTemplateComposition } from "./use-template-composition";
import { useSourceRepair } from "./use-source-repair";
import { PortalAccessNote } from "./portal-access-note";
import { DispatchStatus } from "./dispatch-status";
import type { Candidate, Channel } from "@/types/communications";
import type { useCommunicationsWorkspace } from "./use-workspace";
type Workspace = ReturnType<typeof useCommunicationsWorkspace>;

const scopeFilters = [
  { key: "state", label: "Stato invio", options: [
    ["", "Tutti"], ["already_sent", "Già inviati"], ["draft", "Bozza"], ["ready", "Dati verificati"],
    ["approved", "Approvato"], ["queued", "In coda"], ["sending", "Invio in corso"],
    ["submitted", "Trasmesso al gestore"], ["accepted", "Accettato"], ["delivered", "Consegnato"],
    ["not_delivered", "Mancata consegna"], ["uncertain", "Esito da verificare"],
    ["failed", "Invio fallito"], ["cancelled", "Annullato"],
  ] },
  { key: "step_assigned", label: "Gestione STEP", options: [["false", "Escludi STEP"], ["", "Tutti"], ["true", "Solo STEP"]] },
  { key: "only_postal_sent", label: "Spedizione Poste", options: [["", "Tutti gli avvisi"], ["true", "Solo spediti tramite Poste"]] },
  { key: "payment_state", label: "Pagamento", options: [
    ["", "Tutti"], ["not_settled", "Escludi saldati"],
    ...Object.entries(PAYMENT_BADGES).map(([code, badge]) => [code, badge.label] as const),
  ] },
] as const;

function ScopeFilters({ workspace }: { workspace: Workspace }) {
  const { filters, setPage, setFilters, setSelected, setMessage } = workspace;
  function chooseVersion(value: string) {
    setPage(1);
    setFilters({ ...filters, prefer_interest: value });
    setSelected(null);
    setMessage(null);
  }
  return <>
    {filters.prefer_interest && <label>Versioni dell’avviso PEC<select className="block rounded-lg border p-2" value={filters.prefer_interest} onChange={event => chooseVersion(event.target.value)}>
      <option value="true">Preferisci la versione con interessi</option>
      <option value="false">Mostra entrambe le versioni</option>
    </select></label>}
      {scopeFilters.map(({ key, label, options }) => <label key={key}>{label}<select className="block rounded-lg border p-2" value={filters[key]} onChange={(event) => { setPage(1); setFilters({ ...filters, [key]: event.target.value }); }}>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select></label>)}
  </>;
}

function QuickCandidateFilters({ workspace }: { workspace: Workspace }) {
  const { filters, setFilters, setPage, status, refresh } = workspace;
  return <>
      <label>Cerca nominativo, CF o avviso<input className="block rounded-lg border p-2" value={filters.q} onChange={(event) => { setPage(1); setFilters({ ...filters, q: event.target.value }); }} /></label>
      {(["has_pec", "has_email"] as const).map((key) => <label key={key}>{key === "has_pec" ? "Presenza PEC" : "Presenza email"}<select className="block rounded-lg border p-2" value={filters[key]} onChange={(event) => { setPage(1); setFilters({ ...filters, [key]: event.target.value }); }}><option value="">Tutti</option><option value="true">Presente</option><option value="false">Assente</option></select></label>)}
      <ScopeFilters workspace={workspace} />
      <button className="btn-secondary" disabled={status.busy} onClick={() => void refresh()}>Aggiorna stati</button>
  </>;
}

export function CandidateFilters({ workspace }: { workspace: Workspace }) {
  const { filters, setFilters, setPage, data } = workspace;
  return <div className="min-w-0 space-y-3 rounded-2xl border bg-white p-3 xl:col-span-2"><div className="flex flex-wrap items-end gap-3">
      <QuickCandidateFilters workspace={workspace} />
      </div><details><summary className="cursor-pointer text-sm font-medium">Altri filtri · account, date, lotto e notifica</summary><div className="mt-3 flex flex-wrap items-end gap-3">
      <label>Recapito<select className="block rounded-lg border p-2" value={filters.has_contact} onChange={(event) => { setPage(1); setFilters({ ...filters, has_contact: event.target.value }); }}><option value="">Tutti</option><option value="true">Presente</option><option value="false">Assente</option></select></label>
      <label>Account<select className="block rounded-lg border p-2" value={filters.account_id} onChange={(event) => { setPage(1); setFilters({ ...filters, account_id: event.target.value }); }}><option value="">Tutti</option>{data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
      <label>Dal<input className="block rounded-lg border p-2" type="date" value={filters.date_from} onChange={(event) => { setPage(1); setFilters({ ...filters, date_from: event.target.value }); }} /></label>
      <label>Al<input className="block rounded-lg border p-2" type="date" value={filters.date_to} onChange={(event) => { setPage(1); setFilters({ ...filters, date_to: event.target.value }); }} /></label>
      <label>Lotto (UUID)<input className="block rounded border p-2" value={filters.batch_id} onChange={(event) => { setPage(1); setFilters({ ...filters, batch_id: event.target.value }); }} /></label>
      <label>Notifica<select className="block rounded border p-2" value={filters.notification_state} onChange={(event) => { setPage(1); setFilters({ ...filters, notification_state: event.target.value }); }}><option value="">Tutte</option>{["nessuna_evidenza", "invio_in_corso", "tentativo_senza_notifica", "perfezionata", "da_verificare"].map((value) => <option key={value}>{value}</option>)}</select></label>
      </div></details>
    </div>;
}

export function CandidateTable({ workspace, channel, canEdit }: { workspace: Workspace; channel: Channel; canEdit: boolean }) {
  const { data, page, setPage } = workspace;
  return <section aria-label="Elenco avvisi" className="min-w-0 space-y-3 xl:sticky xl:top-4"><div className="max-h-[70vh] overflow-auto rounded-2xl border bg-white"><table className="w-full table-fixed text-left text-xs"><caption className="p-3 text-left"><strong className="block text-sm">Solleciti e cumulativi · {data.total} risultati</strong>Clicca un avviso per aprire composizione e PDF. L&apos;eleggibilità viene ricontrollata alla composizione e all&apos;invio.</caption><thead className="sticky top-0 z-20 bg-white"><tr><th className="w-9 p-2"><span className="sr-only">Selezione</span></th><th className="w-[40%] p-2">Avviso / lotto</th><th className="p-2">Contribuente / recapito</th></tr></thead><tbody>{data.items.map((item) => <CandidateRow key={item.id} workspace={workspace} item={item} channel={channel} canEdit={canEdit} />)}</tbody></table></div>
    <nav aria-label="Paginazione candidati" className="flex gap-3"><button className="btn-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Precedente</button><span>{page} / {Math.max(1, Math.ceil(data.total / 25))}</span><button className="btn-secondary" disabled={page * 25 >= data.total} onClick={() => setPage(page + 1)}>Successiva</button></nav></section>;
}

function candidateYears(item: Candidate) {
  return (item.years ?? [item.year]).join(", ");
}

function CandidateNoticeCell({ item }: { item: Candidate }) {
  return <td className="break-words p-2 align-top">
    <strong className="block">{item.notice_number}</strong>
    {item.step_assigned && <span className="my-1 inline-block rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">In gestione a STEP</span>}
    <span className="block text-slate-600">{item.batch_title} <strong>{item.interest_variant}</strong></span>
    <span className="mt-1 block">{candidateYears(item)} · {item.amount} €</span>
    <span className="mt-1 flex flex-wrap items-center gap-1">{item.document_state}<PaymentStatusBadges states={item.payment_state} /></span>
  </td>;
}

function CandidateDispatchStatus({ item, channel }: { item: Candidate; channel: Channel }) {
  if (item.other_pec_state) return <span>Altra versione · <DispatchStatus channel="pec" state={item.other_pec_state} /></span>;
  return <DispatchStatus channel={channel} state={item.communication_state} />;
}

function CandidateRow({ workspace, item, channel, canEdit }: { workspace: Workspace; item: Candidate; channel: Channel; canEdit: boolean }) {
  const { selected, setSelected, setMessage, status, setCompose, open } = workspace;
  const blocked = status.busy || (!canEdit && !item.message_id);
  const isSelected = selected?.id === item.id;
  return <tr aria-label={`Apri avviso ${item.notice_number}`} aria-disabled={blocked} tabIndex={blocked ? -1 : 0} data-selected={isSelected}
    className="cursor-pointer border-t bg-white hover:bg-[#f7f9f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 aria-disabled:cursor-default data-[selected=true]:bg-[#eef3ea]"
    onClick={() => {
      if (blocked) return;
      void open(item);
    }}
    onKeyDown={(event) => {
      if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
      event.preventDefault(); event.currentTarget.click();
    }}>
    <td className="p-2 align-top"><input type="checkbox" aria-label={`Seleziona ${item.notice_number}`} checked={isSelected} disabled={!canEdit || status.busy} onClick={(event) => event.stopPropagation()} onChange={(event) => { setMessage(null); setSelected(event.target.checked ? item : null); setCompose({ recipient: item[channel] || "", account_id: "", template_id: "", subject: "", body: "", expected_source_sha256: "" }); }} /></td>
    <CandidateNoticeCell item={item} />
    <td className="break-words p-2 align-top"><strong className="block">{item.display_name}</strong><span className="block">{item.tax_code}</span><span className="my-1 block break-all">{item[channel] || "Da verificare"}</span><span className="block">{item.notification_state}</span><CandidateDispatchStatus item={item} channel={channel} /><span className="block">{item.last_event_at}</span>{item.communication_state === "cancelled" && canEdit && <button type="button" className="btn-secondary" disabled={status.busy} onClick={(event) => { event.stopPropagation(); void open(item, true); }}>Nuova revisione</button>}</td>
  </tr>;
}

export function NewCommunication({ workspace, channel, canEdit, token, superAdmin }: { workspace: Workspace; channel: Channel; canEdit: boolean; token: string; superAdmin?: boolean }) {
  const { selected, compose, setCompose, data } = workspace;
  const template = useTemplateComposition({ token, sourceId: selected?.id || "", channel, templates: data.templates, compose, setCompose });
  const repair = useSourceRepair(token, selected?.id || "", compose.expected_source_sha256, template.retry);
  if (!selected || !canEdit) return <div className="space-y-2 p-4"><h2 className="text-lg font-semibold">Composizione e documento</h2><p className="text-sm text-slate-600">Clicca un avviso nell&apos;elenco: qui troverai i campi dell&apos;avviso selezionato e l&apos;anteprima del PDF.</p></div>;
  return <section aria-label="Nuova comunicazione" className="min-w-0 space-y-3 rounded-2xl border bg-white p-3"><CommunicationNoticeHeading notice={selected} />
      <EligibilityNotice workspace={workspace} selected={selected} token={token} channel={channel} superAdmin={superAdmin} template={template} repair={repair} />
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <label className="block min-w-0">Account<select className="mt-1 block w-full rounded border p-2" value={compose.account_id} onChange={(event) => setCompose({ ...compose, account_id: event.target.value })}><option value="">Predefinito autorizzato</option>{data.accounts.filter((account) => account.channel === channel).map((account) => <option value={account.id} key={account.id}>{account.name} · {account.sender}</option>)}</select></label>
      <label className="block min-w-0">Recapito verificato<input type="email" className="mt-1 block w-full rounded border p-2" value={compose.recipient} onChange={(event) => setCompose({ ...compose, recipient: event.target.value })} /></label>
      <label className="block min-w-0">Template approvato<select aria-describedby="template-help" className="mt-1 block w-full rounded border p-2" value={template.templateId} onChange={(event) => template.selectTemplate(event.target.value)}><option value="">Testo personalizzato</option>{template.available.map((value) => <option key={value.id} value={value.id}>{value.name} v{value.version}</option>)}</select></label>
      <label className="col-span-full block min-w-0">Oggetto<input disabled={template.loading} className="mt-1 block w-full rounded border p-2" value={compose.subject} onChange={(event) => setCompose({ ...compose, subject: event.target.value })} /></label>
      <div className="col-span-full min-w-0"><MessageBodyEditor rows={6} value={compose.body} subject={compose.subject} disabled={template.loading} onChange={(body) => setCompose({ ...compose, body })} /></div>
      </div>
      <p id="template-help" className="text-xs text-slate-600">{template.available.length ? "Oggetto e testo vengono caricati con i dati dell’avviso dal template selezionato. Puoi modificarli prima di creare la bozza." : `Nessun template ${channel.toUpperCase()} approvato disponibile. Un amministratore deve creare e approvare una versione in Amministrazione comunicazioni → Template versionati. Poi usa Aggiorna stati.`}</p>
      <PortalAccessNote source={template.portalSource} />
      {template.loading && <p role="status" className="text-sm">Caricamento oggetto e testo del template...</p>}
      {template.error && <div role="alert" className="text-sm text-rose-800">{template.error} <button className="btn-secondary" onClick={template.retry}>Riprova testo</button></div>}
      {template.incomplete && <p role="alert" className="text-sm text-amber-900">Testo incompleto: dati mancanti nel documento ({template.incomplete}). Verifica i dati e il PDF prima di creare la bozza.</p>}
      {template.incomplete.includes("utenza") && <button className="btn-secondary" disabled={repair.busy || !compose.expected_source_sha256} onClick={() => void repair.complete()}>Crea nuova revisione PDF con credenziali</button>}
      {repair.error && <p role="alert" className="text-sm text-rose-800">{repair.error}</p>}
      <SourcePreviewActions key={`${selected.id}:${repair.revision}`} token={token} sourceId={selected.id} workspace={workspace} templateReady={template.ready && !repair.busy} />
    </section>;
}

function EligibilityNotice({ workspace, selected, token, channel, superAdmin, template, repair }: {
  workspace: Workspace; selected: Candidate; token: string; channel: Channel; superAdmin?: boolean;
  template: ReturnType<typeof useTemplateComposition>; repair: ReturnType<typeof useSourceRepair>;
}) {
  const { compose } = workspace;
  return <>
      {template.blocked && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900"><strong>Invio bloccato:</strong> {template.blocked}. Verifica la posizione nel Registro avvisi e aggiorna gli stati.</p>}
      {superAdmin && (template.blocked || !template.templateId) && <EligibilityOverrideAction key={`${selected.id}:${channel}:${template.templateId}:${repair.revision}`} sourceId={selected.id} channel={channel} token={token} create={workspace.createOverride} ready={[template.textReady, !repair.busy, !workspace.status.busy, compose.expected_source_sha256, compose.recipient].every(Boolean)} />}
  </>;
}

function CommunicationNoticeHeading({ notice }: { notice: Candidate }) {
  return <header><h2 className="font-semibold">Componi avviso {notice.notice_number}</h2><p className="break-words text-sm"><strong>{notice.display_name}</strong> · CF {notice.tax_code} · {candidateYears(notice)} · {notice.amount} €</p>{notice.document_state === "generated" && <EditNoticeLink itemId={notice.id} />}</header>;
}
