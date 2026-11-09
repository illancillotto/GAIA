"use client";

import { useSearchParams } from "next/navigation";

import {
  WikiSupportCaseOverview,
  WikiSupportFormSteps,
  WikiSupportHero,
  WikiSupportRecentRequests,
  WikiSupportRequestTypePicker,
  WikiSupportSelectedRequestDetail,
} from "./WikiSupportPageSections";
import {
  createWikiSupportSelectedRequestActions,
  createWikiSupportSubmitActions,
  useWikiSupportDerivedState,
  useWikiSupportFormState,
  useWikiSupportMyRequestsLoad,
  useWikiSupportRequestsState,
  useWikiSupportSearchParamsPrefill,
  useWikiSupportSelectedRequestSync,
} from "./useWikiSupportPageData";

export function WikiSupportPage() {
  const searchParams = useSearchParams();
  const form = useWikiSupportFormState();
  const requests = useWikiSupportRequestsState();
  useWikiSupportSearchParamsPrefill(form, searchParams);
  useWikiSupportMyRequestsLoad(requests);
  const derived = useWikiSupportDerivedState(form, requests, searchParams);
  useWikiSupportSelectedRequestSync(requests, derived.selectedRequest);
  const submitActions = createWikiSupportSubmitActions(form, requests, derived, searchParams);
  const selectedActions = createWikiSupportSelectedRequestActions(requests, derived);

  return (
    <div className="space-y-6">
      <WikiSupportHero {...derived} searchParams={searchParams} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_400px]">
        <section className="rounded-[32px] border border-[#e3e6dc] bg-white p-6 shadow-sm">
          <WikiSupportRequestTypePicker selectedType={derived.selectedType} requestType={form.requestType} setRequestType={form.setRequestType} />

          <form onSubmit={submitActions.handleSubmit} className="mt-5 space-y-5">
            <WikiSupportFormSteps form={form} derived={derived} searchParams={searchParams} />

            {requests.successMessage ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{requests.successMessage}</div> : null}
            {requests.error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{requests.error}</div> : null}

            <div className="flex flex-col gap-3 rounded-[24px] border border-[#dbe5dc] bg-[#f7faf7] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-[#223d30]">Prima dell&apos;invio</p>
                <p className="mt-1 text-sm text-[#5f6e67]">
                  {derived.completedChecklist === 3
                    ? "Il caso ha abbastanza contesto per un triage rapido."
                    : "Aggiungi almeno sintesi, contesto e un dettaglio operativo per ridurre i passaggi successivi."}
                </p>
              </div>
              <button type="submit" disabled={requests.saving} className="rounded-full bg-[#1D4E35] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#163d29] disabled:opacity-50">
                {requests.saving ? "Registrazione..." : "Registra segnalazione"}
              </button>
            </div>
          </form>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <WikiSupportCaseOverview {...derived} summary={requests.summary} />

          <WikiSupportRecentRequests myRequests={requests.myRequests} setSelectedRequestId={requests.setSelectedRequestId} selectedRequest={derived.selectedRequest} />

          <section className="rounded-[28px] border border-[#e3e6dc] bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-[#223d30]">Stato della richiesta selezionata</p>
            {derived.selectedRequest ? (
              <WikiSupportSelectedRequestDetail selectedRequest={derived.selectedRequest} requests={requests} actions={selectedActions} />
            ) : (
              <p className="mt-3 text-sm text-gray-500">Seleziona una richiesta per leggere gli ultimi aggiornamenti.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
