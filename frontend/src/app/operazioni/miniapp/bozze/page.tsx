"use client";

import Link from "next/link";

import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { deleteDraft } from "@/features/operazioni/utils/offline-drafts";
import { BozzeDraftsPanel, BozzeHero, BozzeMetrics } from "./bozze-sections";
import { useBozzeState, useSyncDraft, useSyncPendingDrafts } from "./use-bozze-state";

function BozzeContent() {
  const state = useBozzeState();
  const syncDraft = useSyncDraft(state);
  const syncPendingDrafts = useSyncPendingDrafts(state, syncDraft);

  async function removeDraft(id: string) {
    await deleteDraft(id);
    await state.loadData();
  }

  return (
    <div className="page-stack">
      <BozzeHero
        pendingCount={state.pendingCount}
        isOnline={state.isOnline}
        syncingIds={state.syncingIds}
        syncPendingDrafts={syncPendingDrafts}
      />

      <BozzeMetrics
        drafts={state.drafts}
        pendingCount={state.pendingCount}
      />

      <BozzeDraftsPanel
        drafts={state.drafts}
        error={state.error}
        feedback={state.feedback}
        isLoading={state.isLoading}
        isOnline={state.isOnline}
        syncingIds={state.syncingIds}
        syncDraft={syncDraft}
        removeDraft={removeDraft}
      />

      <div className="flex gap-3">
        <Link href="/operazioni/miniapp" className="btn-secondary">
          Torna alla Mini-App
        </Link>
        <Link href="/operazioni" className="btn-secondary">
          Dashboard Operazioni
        </Link>
      </div>
    </div>
  );
}

export default function MiniAppBozzePage() {
  return (
    <OperazioniModulePage
      title="Bozze locali"
      description="Bozze salvate in locale e sincronizzazione con il backend."
      breadcrumb="Mini-app"
    >
      {() => <BozzeContent />}
    </OperazioniModulePage>
  );
}
