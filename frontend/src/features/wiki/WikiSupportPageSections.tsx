import type { ChangeEventHandler, ReactNode } from "react";
import type { ReadonlyURLSearchParams } from "next/navigation";

import { WikiSupportSummaryCounters } from "./WikiSupportSummaryCounters";
import {
  IMPACT_OPTIONS,
  REOPENABLE_REQUEST_STATUSES,
  REQUEST_TYPE_OPTIONS,
  SEVERITY_OPTIONS,
  type SupportIntent,
  type WikiSupportDerivedState,
  type WikiSupportFormState,
  type WikiSupportRequestsState,
  type WikiSupportSelectedRequestActions,
} from "./useWikiSupportPageData";
import type { WikiRequest } from "@/types/api";

const FIELD_CONTROL_CLASS = "w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10";

const FIELD_TEXTAREA_CLASS = "w-full rounded-2xl border border-gray-200 px-4 py-3 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10";

function prettyRequestType(value: string): string {
  return REQUEST_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

function prettyStatus(value: WikiRequest["status"]): string {
  if (value === "new") return "Nuova";
  if (value === "triaged") return "Triaged";
  if (value === "investigating") return "In analisi";
  if (value === "waiting_user") return "In attesa di te";
  if (value === "planned") return "Pianificata";
  if (value === "resolved") return "Risolta";
  if (value === "duplicate") return "Duplicata";
  if (value === "rejected") return "Respinta";
  return value;
}

function statusTone(value: WikiRequest["status"]): string {
  if (value === "resolved") return "border-green-200 bg-green-50 text-green-700";
  if (value === "planned") return "border-sky-200 bg-sky-50 text-sky-700";
  if (value === "waiting_user") return "border-violet-200 bg-violet-50 text-violet-700";
  if (value === "investigating") return "border-amber-200 bg-amber-50 text-amber-700";
  if (value === "duplicate") return "border-gray-200 bg-gray-50 text-gray-700";
  if (value === "rejected") return "border-rose-200 bg-rose-50 text-rose-700";
  return "border-emerald-200 bg-emerald-50 text-emerald-700";
}

function formatDateTime(value: string | null): string {
  if (!value) return "n/d";
  try {
    return new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
  } catch {
    return value;
  }
}

function formatFieldLabel(value: string): string {
  return value
    .replace(/[_/]+/g, " ")
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

function HeroStatCard({ label, valueClassName, value, description }: { label: string; valueClassName: string; value: ReactNode; description: ReactNode }) {
  return (
    <div className="rounded-[22px] border border-white/70 bg-white/70 p-4 shadow-sm backdrop-blur">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#6b7f73]">{label}</p>
      <p className={`mt-2 ${valueClassName} font-semibold text-[#1b3126]`}>{value}</p>
      <p className="mt-1 text-sm text-[#4f6358]">{description}</p>
    </div>
  );
}

function GuideStep({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-2xl border border-sky-200/70 bg-white/75 px-3 py-3 text-sm text-sky-900">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-xs leading-5 text-sky-800">{description}</p>
    </div>
  );
}

function StepHeading({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-sm font-semibold text-[#223d30]">{title}</p>
        <p className="mt-1 text-sm text-[#5f6e67]">{description}</p>
      </div>
      <div className="rounded-full border border-[#d8e5da] bg-white px-3 py-1 text-xs font-medium text-[#305642]">
        {children}
      </div>
    </div>
  );
}

function SupportField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="space-y-2">
      <span className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</span>
      {children}
    </label>
  );
}

function SupportInput({ label, value, onChange, placeholder }: { label: string; value: string; onChange: ChangeEventHandler<HTMLInputElement>; placeholder: string }) {
  return (
    <SupportField label={label}>
      <input value={value} onChange={onChange} className={FIELD_CONTROL_CLASS} placeholder={placeholder} />
    </SupportField>
  );
}

function SupportTextarea({ label, value, onChange, rows, placeholder }: { label: string; value: string; onChange: ChangeEventHandler<HTMLTextAreaElement>; rows: number; placeholder: string }) {
  return (
    <SupportField label={label}>
      <textarea value={value} onChange={onChange} rows={rows} className={FIELD_TEXTAREA_CLASS} placeholder={placeholder} />
    </SupportField>
  );
}

function SupportSelect({ label, value, onChange, options }: { label: string; value: string; onChange: ChangeEventHandler<HTMLSelectElement>; options: ReadonlyArray<{ value: string; label: string }> }) {
  return (
    <SupportField label={label}>
      <select
        className={FIELD_CONTROL_CLASS}
        value={value}
        onChange={onChange}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </SupportField>
  );
}

function RequestStatusPill({ status }: { status: WikiRequest["status"] }) {
  return <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${statusTone(status)}`}>{prettyStatus(status)}</span>;
}

function NeutralPill({ children }: { children: ReactNode }) {
  return <span className="rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs font-medium text-gray-700">{children}</span>;
}

function FeedbackRatingButton({ active, activeClassName, onClick, children }: { active: boolean; activeClassName: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-medium ${active ? activeClassName : "border-gray-200 bg-white text-gray-700"}`}
    >
      {children}
    </button>
  );
}

type WikiSupportHeroProps = Pick<
  WikiSupportDerivedState,
  "completedChecklist" | "contextCoverage" | "selectedType" | "severityLabel" | "impactLabel" | "contextSignals"
> & { searchParams: ReadonlyURLSearchParams };

export function WikiSupportHero({
  completedChecklist,
  contextCoverage,
  selectedType,
  severityLabel,
  impactLabel,
  contextSignals,
  searchParams,
}: WikiSupportHeroProps) {
  return (
    <section className="overflow-hidden rounded-[32px] border border-[#d7dfd6] bg-[radial-gradient(circle_at_top_left,_rgba(221,238,227,0.96),_rgba(248,246,239,0.98)_48%,_rgba(255,255,255,0.99))] p-6 shadow-sm">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(360px,1fr)]">
        <div className="space-y-4">
          <div className="inline-flex items-center rounded-full border border-white/70 bg-white/75 px-4 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#1D4E35] shadow-sm">
            Supporto Wiki
          </div>
          <h2 className="max-w-3xl text-3xl font-semibold tracking-tight text-[#1b3126]">
            Un solo punto per chiedere aiuto, segnalare anomalie e proporre miglioramenti su GAIA.
          </h2>
          <p className="max-w-3xl text-sm leading-7 text-[#3f5a4d]">
            Questa pagina trasforma una domanda o una frizione del Wiki in un caso strutturato che gli admin possono
            prendere in carico, classificare e usare per capire i bisogni reali degli utenti.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <HeroStatCard label="Stato intake" valueClassName="text-2xl" value={<>{completedChecklist}/3</>} description="elementi chiave compilati" />
            <HeroStatCard label="Contesto" valueClassName="text-2xl" value={contextCoverage} description="segnali già agganciati al caso" />
            <HeroStatCard label="Percorso scelto" valueClassName="text-base" value={selectedType.label} description={<>{severityLabel} · {impactLabel}</>} />
          </div>
        </div>
        <div className="space-y-3">
          <div className="rounded-[28px] border border-sky-200 bg-sky-50/75 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-sky-900">Come usarla</p>
                <p className="mt-1 text-sm leading-6 text-sky-800">Lascia una richiesta già triage-ready: più il caso è nitido, meno rimbalzi servono dopo.</p>
              </div>
              <div className="rounded-full border border-sky-200 bg-white px-3 py-1 text-xs font-medium text-sky-900">
                {completedChecklist === 3 ? "Pronta all&apos;invio" : "Compilazione guidata"}
              </div>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <GuideStep title="1. Inquadra il bisogno" description="Scegli il tipo richiesta che governa il triage." />
              <GuideStep title="2. Fissa il contesto" description="Modulo, pagina e snapshot aiutano a ricostruire il caso." />
              <GuideStep title="3. Descrivi l&apos;esito" description="Spiega cosa succede, cosa ti aspetti e dove vuoi arrivare." />
            </div>
          </div>
          <div className="rounded-[28px] border border-emerald-200 bg-emerald-50/70 p-5">
            <p className="text-sm font-semibold text-emerald-900">Contesto che verrà salvato</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-emerald-900">
              {contextSignals.length > 0 ? (
                contextSignals.map((item) => (
                  <span key={item.label} className="rounded-full border border-emerald-200 bg-white px-3 py-1">
                    {item.label}: {item.value}
                  </span>
                ))
              ) : (
                <span className="rounded-full border border-dashed border-emerald-300 bg-white/75 px-3 py-1 text-emerald-800">
                  Nessun contesto strutturato precompilato
                </span>
              )}
              {searchParams.get("draft_id") ? (
                <span className="rounded-full border border-emerald-200 bg-white px-3 py-1">Snapshot del caso pronto</span>
              ) : null}
            </div>
            <p className="mt-3 text-sm leading-6 text-emerald-900/90">
              Quando disponibile, il sistema allega screenshot e snapshot UI del punto esatto in cui stavi lavorando.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

type WikiSupportRequestTypePickerProps = Pick<WikiSupportDerivedState, "selectedType"> &
  Pick<WikiSupportFormState, "requestType" | "setRequestType">;

export function WikiSupportRequestTypePicker({ selectedType, requestType, setRequestType }: WikiSupportRequestTypePickerProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-[#ebeee6] pb-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-[#223d30]">Nuova segnalazione</p>
          <p className="max-w-2xl text-sm leading-6 text-[#5f6e67]">
            Compila il caso con il livello di dettaglio minimo utile per il triage. Il blocco sotto ti guida
            prima sulla classificazione, poi sul contesto e infine sulla descrizione operativa.
          </p>
        </div>
        <div className="rounded-[24px] border border-[#dbe7dc] bg-[#f7faf7] px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#728578]">Categoria corrente</p>
          <p className="mt-2 text-base font-semibold text-[#1b3126]">{selectedType.label}</p>
          <p className="mt-1 max-w-[16rem] text-xs leading-5 text-[#587064]">{selectedType.hint}</p>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {REQUEST_TYPE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setRequestType(option.value)}
            className={`rounded-[24px] border px-4 py-4 text-left transition ${
              requestType === option.value
                ? "border-[#1D4E35] bg-[#f4f9f4] shadow-[0_10px_28px_rgba(29,78,53,0.08)]"
                : "border-[#e8ece5] bg-[#fbfcfa] hover:border-[#c9d8cb] hover:bg-white"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-[#223d30]">{option.label}</p>
              <span className={`h-3 w-3 rounded-full ${requestType === option.value ? "bg-[#1D4E35]" : "bg-[#d6ddd5]"}`} />
            </div>
            <p className="mt-2 text-sm leading-6 text-[#5d6d65]">{option.hint}</p>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#93a097]">{option.category}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

type WikiSupportFormStepsProps = {
  form: WikiSupportFormState;
  derived: Pick<WikiSupportDerivedState, "severityLabel" | "impactLabel" | "contextCoverage" | "contextSignals">;
  searchParams: ReadonlyURLSearchParams;
};

export function WikiSupportFormSteps({ form, derived, searchParams }: WikiSupportFormStepsProps) {
  return (
    <>
      <div className="rounded-[28px] border border-[#e7ece4] bg-[#fbfcfa] p-5">
        <StepHeading title="1. Priorità del caso" description="Definisci urgenza e ampiezza dell&apos;impatto per aiutare il triage.">
          {derived.severityLabel} · {derived.impactLabel}
        </StepHeading>
      <div className="grid gap-4 md:grid-cols-2">
        <SupportSelect label="Tipo richiesta" value={form.requestType} onChange={(event) => form.setRequestType(event.target.value as SupportIntent)} options={REQUEST_TYPE_OPTIONS} />
        <SupportInput label="Modulo" value={form.moduleKey} onChange={(event) => form.setModuleKey(event.target.value)} placeholder="es. rete, accessi, catasto" />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <SupportSelect label="Severità" value={form.severity} onChange={(event) => form.setSeverity(event.target.value as (typeof SEVERITY_OPTIONS)[number]["value"])} options={SEVERITY_OPTIONS} />
        <SupportSelect label="Impatto" value={form.impactScope} onChange={(event) => form.setImpactScope(event.target.value as (typeof IMPACT_OPTIONS)[number]["value"])} options={IMPACT_OPTIONS} />
      </div>
      </div>

      <div className="rounded-[28px] border border-[#e7ece4] bg-[#fbfcfa] p-5">
        <StepHeading title="2. Contesto catturato" description="Qui confermi dove stavi lavorando e cosa il sistema può collegare al caso.">
          {derived.contextCoverage > 0 ? `${derived.contextCoverage} riferimenti agganciati` : "Contesto da completare"}
        </StepHeading>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {derived.contextSignals.length > 0 ? derived.contextSignals.map((item) => (
            <div key={item.label} className="rounded-[22px] border border-[#e3e8e1] bg-white px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8a958e]">{item.label}</p>
              <p className="mt-2 break-all text-sm font-medium text-[#223d30]">{item.value}</p>
            </div>
          )) : (
            <div className="rounded-[22px] border border-dashed border-[#d8ddd7] bg-white/80 px-4 py-4 text-sm text-[#6c7770] sm:col-span-2 xl:col-span-4">
              Nessun contesto precompilato: puoi comunque inviare il caso, ma modulo, pagina e conversazione lo renderanno molto più ricostruibile.
            </div>
          )}
          {searchParams.get("draft_id") ? (
            <div className="rounded-[22px] border border-emerald-200 bg-emerald-50 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-800">Artifact pronti</p>
              <p className="mt-2 text-sm font-medium text-emerald-900">Screenshot e snapshot UI verranno allegati automaticamente.</p>
            </div>
          ) : null}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <SupportInput label="Pagina" value={form.pagePath} onChange={(event) => form.setPagePath(event.target.value)} placeholder="/wiki, /network/devices, ..." />
          <SupportInput label="Conversation ID" value={form.conversationId} onChange={(event) => form.setConversationId(event.target.value)} placeholder="UUID conversazione Wiki" />
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <SupportInput label="Contesto articolo" value={form.contextArticle} onChange={(event) => form.setContextArticle(event.target.value)} placeholder="source_file indicizzato" />
          <SupportTextarea label="Risposta del Wiki" value={form.agentResponse} onChange={(event) => form.setAgentResponse(event.target.value)} rows={2} placeholder="Ultima risposta data dall'assistente" />
        </div>
      </div>

      <div className="rounded-[28px] border border-[#e7ece4] bg-[#fbfcfa] p-5">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-[#223d30]">3. Descrivi il caso</p>
          <p className="text-sm text-[#5f6e67]">Qui trasformi il bisogno in un caso operativo leggibile da chi dovrà analizzarlo o svilupparlo.</p>
        </div>
        <label className="mt-4 block space-y-2">
          <span className="text-xs font-medium uppercase tracking-wide text-gray-400">Domanda o sintesi problema</span>
          <textarea value={form.question} onChange={(event) => form.setQuestion(event.target.value)} rows={3} className={FIELD_TEXTAREA_CLASS} placeholder="Descrivi in una frase cosa ti serve o cosa non sta funzionando." />
        </label>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <SupportTextarea label="Comportamento osservato" value={form.observedBehavior} onChange={(event) => form.setObservedBehavior(event.target.value)} rows={4} placeholder="Cosa succede oggi" />
          <SupportTextarea label="Comportamento atteso" value={form.expectedBehavior} onChange={(event) => form.setExpectedBehavior(event.target.value)} rows={4} placeholder="Come dovrebbe andare" />
          <SupportTextarea label="Esito desiderato" value={form.desiredOutcome} onChange={(event) => form.setDesiredOutcome(event.target.value)} rows={4} placeholder="Quale aiuto o miglioramento ti aspetti" />
        </div>
      </div>
    </>
  );
}

type WikiSupportCaseOverviewProps = Pick<
  WikiSupportDerivedState,
  "completedChecklist" | "requestChecklist" | "selectedType" | "severityLabel" | "impactLabel" | "contextSignals"
> &
  Pick<WikiSupportRequestsState, "summary">;

export function WikiSupportCaseOverview({
  completedChecklist,
  requestChecklist,
  summary,
  selectedType,
  severityLabel,
  impactLabel,
  contextSignals,
}: WikiSupportCaseOverviewProps) {
  return (
    <>
      <section className="rounded-[28px] border border-[#dce6dd] bg-[linear-gradient(180deg,_#ffffff,_#f5f9f6)] p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#223d30]">Riepilogo invio</p>
            <p className="mt-1 text-sm text-[#5f6e67]">Vista rapida di quello che stai lasciando al team.</p>
          </div>
          <div className="rounded-full border border-[#dbe7dc] bg-white px-3 py-1 text-xs font-medium text-[#315744]">
            {completedChecklist}/3 completi
          </div>
        </div>
        <div className="mt-4 space-y-2">
          {requestChecklist.map((item) => (
            <div key={item.label} className={`flex items-center justify-between rounded-2xl border px-3 py-3 text-sm ${item.done ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-[#e4e9e3] bg-white text-[#5f6e67]"}`}>
              <span>{item.label}</span>
              <span className="text-xs font-semibold uppercase tracking-[0.18em]">{item.done ? "Ok" : "Manca"}</span>
            </div>
          ))}
        </div>
      </section>

      <WikiSupportSummaryCounters summary={summary} />

      <section className="rounded-[28px] border border-[#e3e6dc] bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold text-[#223d30]">Contesto del caso</p>
        <div className="mt-3 space-y-3">
          <div className="rounded-2xl border border-[#e8ece5] bg-[#fafbf9] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8b978f]">Richiesta</p>
            <p className="mt-2 text-sm font-medium text-[#223d30]">{selectedType.label}</p>
            <p className="mt-1 text-sm leading-6 text-[#5d6d65]">{selectedType.hint}</p>
          </div>
          <div className="rounded-2xl border border-[#e8ece5] bg-[#fafbf9] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8b978f]">Parametri attuali</p>
            <div className="mt-2 grid gap-2 text-sm text-[#223d30]">
              <p><span className="font-medium">Severità:</span> {severityLabel}</p>
              <p><span className="font-medium">Impatto:</span> {impactLabel}</p>
              <p><span className="font-medium">Categoria:</span> {selectedType.category}</p>
            </div>
          </div>
          {contextSignals.length > 0 ? (
            <div className="rounded-2xl border border-[#e8ece5] bg-[#fafbf9] px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8b978f]">Riferimenti agganciati</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {contextSignals.map((item) => (
                  <span key={item.label} className="rounded-full border border-[#dce4dd] bg-white px-3 py-1 text-xs text-[#305642]">
                    {formatFieldLabel(item.label)}: {item.value}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}

type WikiSupportRecentRequestsProps = Pick<WikiSupportRequestsState, "myRequests" | "setSelectedRequestId"> &
  Pick<WikiSupportDerivedState, "selectedRequest">;

export function WikiSupportRecentRequests({ myRequests, setSelectedRequestId, selectedRequest }: WikiSupportRecentRequestsProps) {
  return (
    <section className="rounded-[28px] border border-[#e3e6dc] bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#223d30]">Le tue richieste recenti</p>
          <p className="mt-1 text-xs text-gray-500">Qui trovi aggiornamenti admin, messaggi di risoluzione e la raccolta del tuo feedback.</p>
        </div>
        <div className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
          {myRequests.filter((item) => item.has_unread_update).length} aggiornamenti da leggere
        </div>
      </div>
      <div className="mt-3 space-y-2">
        {myRequests.length > 0 ? myRequests.slice(0, 8).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelectedRequestId(item.id)}
            className={`w-full rounded-2xl border px-4 py-3 text-left transition ${selectedRequest?.id === item.id ? "border-[#1D4E35] bg-[#f5f9f6]" : "border-gray-200 bg-[#fafaf7] hover:border-[#bfd0c3]"}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <NeutralPill>{prettyRequestType(item.request_type)}</NeutralPill>
              <RequestStatusPill status={item.status} />
              {item.has_unread_update ? (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Nuovo aggiornamento</span>
              ) : null}
            </div>
            <p className="mt-2 text-sm font-medium text-gray-900">{item.user_question}</p>
            <p className="mt-1 text-xs text-gray-500">
              {item.module_key ? `Modulo ${item.module_key}` : "Modulo non indicato"} · aggiornato {formatDateTime(item.updated_at)}
            </p>
          </button>
        )) : <p className="text-sm text-gray-500">Nessuna richiesta registrata dal tuo account.</p>}
      </div>
    </section>
  );
}

type WikiSupportSelectedRequestDetailProps = {
  selectedRequest: WikiRequest;
  requests: Pick<
    WikiSupportRequestsState,
    "feedbackRating" | "setFeedbackRating" | "feedbackNotes" | "setFeedbackNotes" | "feedbackSaving" | "reopenReason" | "setReopenReason" | "reopening"
  >;
  actions: WikiSupportSelectedRequestActions;
};

export function WikiSupportSelectedRequestDetail({ selectedRequest, requests, actions }: WikiSupportSelectedRequestDetailProps) {
  return (
    <div className="mt-3 space-y-4">
      <div className="flex flex-wrap gap-2">
        <RequestStatusPill status={selectedRequest.status} />
        <NeutralPill>{prettyRequestType(selectedRequest.request_type)}</NeutralPill>
        <NeutralPill>Ultimo update {formatDateTime(selectedRequest.last_admin_update_at ?? selectedRequest.updated_at)}</NeutralPill>
      </div>

      {selectedRequest.resolution_message ? (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-800">Messaggio dall&apos;amministrazione</p>
          <p className="mt-2 text-sm leading-relaxed text-sky-950">{selectedRequest.resolution_message}</p>
        </div>
      ) : null}

      {selectedRequest.admin_notes ? (
        <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Note operative</p>
          <p className="mt-2 text-sm leading-relaxed text-gray-700">{selectedRequest.admin_notes}</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm text-gray-500">
          Nessuna nota admin disponibile al momento.
        </div>
      )}

      <form onSubmit={actions.handleFeedbackSubmit} className="space-y-3 rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Feedback finale</p>
          <p className="mt-1 text-sm text-gray-600">Aiuta gli admin a capire se il supporto è stato utile o se il caso va riaperto.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <FeedbackRatingButton active={requests.feedbackRating === "helpful"} activeClassName="border-emerald-300 bg-emerald-50 text-emerald-800" onClick={() => requests.setFeedbackRating("helpful")}>
            Utile / risolto
          </FeedbackRatingButton>
          <FeedbackRatingButton active={requests.feedbackRating === "not_helpful"} activeClassName="border-rose-300 bg-rose-50 text-rose-800" onClick={() => requests.setFeedbackRating("not_helpful")}>
            Non risolto / incompleto
          </FeedbackRatingButton>
        </div>
        <textarea
          value={requests.feedbackNotes}
          onChange={(event) => requests.setFeedbackNotes(event.target.value)}
          rows={3}
          placeholder="Cosa ti è stato utile o cosa manca ancora?"
          className={FIELD_TEXTAREA_CLASS}
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-gray-500">
            {selectedRequest.user_feedback_submitted_at ? `Ultimo feedback: ${formatDateTime(selectedRequest.user_feedback_submitted_at)}` : "Nessun feedback inviato."}
          </p>
          <button type="submit" disabled={requests.feedbackSaving} className="rounded-full bg-[#1D4E35] px-4 py-2 text-xs font-medium text-white hover:bg-[#163d29] disabled:opacity-50">
            {requests.feedbackSaving ? "Invio..." : "Invia feedback"}
          </button>
        </div>
      </form>

      {REOPENABLE_REQUEST_STATUSES.has(selectedRequest.status) ? (
        <form onSubmit={actions.handleReopenSubmit} className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Riapri il caso</p>
            <p className="mt-1 text-sm text-rose-900">Usalo se il problema non è risolto o il caso è stato accorpato in modo non corretto.</p>
          </div>
          <textarea
            value={requests.reopenReason}
            onChange={(event) => requests.setReopenReason(event.target.value)}
            rows={3}
            placeholder="Spiega perché vuoi riaprire la richiesta."
            className="w-full rounded-2xl border border-rose-200 bg-white px-4 py-3 text-sm text-gray-700 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-200"
          />
          <div className="flex justify-end">
            <button type="submit" disabled={requests.reopening} className="rounded-full bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800 disabled:opacity-50">
              {requests.reopening ? "Riapertura..." : "Riapri richiesta"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
