"use client";

import { RuoloAvvisiSection } from "@/components/ruolo/ruolo-avvisi-section";
import { UtenzePaymentNoticesBody, UtenzePaymentNoticesHeader } from "@/components/utenze/utenze-payment-notices-sections";
import { createUtenzePaymentNoticesActions, useUtenzePaymentNoticesState } from "@/components/utenze/use-utenze-payment-notices";
import { buildPaymentNoticeSummary } from "@/lib/utenze-payment-notices-summary";

type Props = {
  subjectId: string;
  token: string;
  compact?: boolean;
};

function SubjectRuoloSection({ compact, subjectId, token }: Props) {
  if (compact) return null;
  return <RuoloAvvisiSection subjectId={subjectId} token={token} />;
}

const SECTION_LAYOUTS = {
  compact: { header: "border-b border-[#edf1eb] px-5 py-4", body: "space-y-4 p-4" },
  full: { header: "border-b border-[#edf1eb] p-5", body: "space-y-4 p-5" },
};

export function UtenzePaymentNoticesSection({ subjectId, token, compact = false }: Props) {
  const state = useUtenzePaymentNoticesState(subjectId, token);
  const actions = createUtenzePaymentNoticesActions(state, subjectId, token);

  const summary = buildPaymentNoticeSummary(state.notices);
  const latestSync = state.notices[0]?.synced_at;
  const latestSyncLabel = latestSync ? `Ultima sync: ${new Date(latestSync).toLocaleString("it-IT")}` : "Sync disponibile";
  const noticeCountLabel = `${state.notices.length} avviso${state.notices.length !== 1 ? "i" : ""}`;
  const layout = compact ? SECTION_LAYOUTS.compact : SECTION_LAYOUTS.full;

  return (
    <div className="space-y-5">
      <SubjectRuoloSection compact={compact} subjectId={subjectId} token={token} />
      <section className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
        <div className={layout.header}>
          <UtenzePaymentNoticesHeader
            compact={compact}
            handleRefreshFromInCass={actions.handleRefreshFromInCass}
            latestSyncLabel={latestSyncLabel}
            monitoredJobId={state.monitoredJobId}
            noticeCountLabel={noticeCountLabel}
            summary={summary}
            syncing={state.syncing}
          />
        </div>
        <div className={layout.body}>
          <UtenzePaymentNoticesBody
            compact={compact}
            error={state.error}
            loading={state.loading}
            notices={state.notices}
            summary={summary}
            syncMessage={state.syncMessage}
          />
        </div>
      </section>
    </div>
  );
}
