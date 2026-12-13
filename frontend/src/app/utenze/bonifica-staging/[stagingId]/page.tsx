"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { UtenzeModulePage } from "@/components/utenze/utenze-module-page";
import { CheckIcon, RefreshIcon } from "@/components/ui/icons";
import {
  approveUtenzeBonificaStagingItem,
  getUtenzeBonificaStagingItem,
  rejectUtenzeBonificaStagingItem,
} from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { BonificaUserStaging } from "@/types/api";

import { StagingDetailPanels } from "./staging-detail-panels";

export default function UtenzeBonificaStagingDetailPage() {
  const params = useParams<{ stagingId: string }>();
  const stagingId = params?.stagingId ?? "";

  return (
    <UtenzeModulePage
      title="Dettaglio staging consorziato"
      description="Revisione record importato da WhiteCompany prima dell'import verso Utenze."
      breadcrumb="Utenze / Staging consorziati"
    >
      {({ token }) => <Detail token={token} stagingId={stagingId} />}
    </UtenzeModulePage>
  );
}

function Detail({ token, stagingId }: { token: string; stagingId: string }) {
  const router = useRouter();
  const [item, setItem] = useState<BonificaUserStaging | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const response = await getUtenzeBonificaStagingItem(token, stagingId);
      setItem(response);
      setError(null);
    } catch (err) {
      setError(errorMessageOr(err, "Errore caricamento dettaglio staging"));
    } finally {
      setLoading(false);
    }
  }, [stagingId, token]);

  useEffect(() => {
    if (!stagingId) return;
    void load();
  }, [load, stagingId]);

  async function runReviewAction(action: typeof approveUtenzeBonificaStagingItem): Promise<void> {
    if (!stagingId) return;
    setBusy(true);
    try {
      await action(token, stagingId);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page-body">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button className="btn-secondary" type="button" onClick={() => router.push("/utenze/bonifica-staging")}>
            ← Torna alla lista
          </button>
          <button className="btn-secondary" type="button" onClick={() => void load()} disabled={loading}>
            <RefreshIcon className="mr-2 inline h-4 w-4" />
            Aggiorna
          </button>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" type="button" onClick={() => void runReviewAction(rejectUtenzeBonificaStagingItem)} disabled={busy || loading}>
            Rifiuta
          </button>
          <button className="btn-primary" type="button" onClick={() => void runReviewAction(approveUtenzeBonificaStagingItem)} disabled={busy || loading}>
            <CheckIcon className="mr-2 inline h-4 w-4" />
            {item?.matched_subject_id ? "Aggiorna da WhiteCompany" : "Importa in anagrafica"}
          </button>
        </div>
      </div>

      {error ? (
        <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      ) : null}

      {loading ? (
        <div className="rounded-2xl border border-gray-100 bg-white p-5 text-sm text-gray-500">Caricamento dettaglio...</div>
      ) : !item ? (
        <div className="rounded-2xl border border-gray-100 bg-white p-5 text-sm text-gray-500">Record non disponibile.</div>
      ) : (
        <StagingDetailPanels item={item} />
      )}
    </section>
  );
}
