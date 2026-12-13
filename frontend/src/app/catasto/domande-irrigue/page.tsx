"use client";

import { useCallback, useEffect, useState } from "react";

import {
  DomandeIrrigueFilters,
  DomandeIrrigueHero,
  DomandeIrrigueList,
  PAGE_LIMIT,
  RuoloReconciliationPanel,
  StatoDistributionPanel,
} from "./domande-irrigue-parts";
import { CatastoPage } from "@/components/catasto/catasto-page";
import {
  catastoGetDomandeIrrigueRuoloReconciliation,
  catastoGetDomandeIrrigueSummary,
  catastoListDomandeIrrigue,
} from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type {
  CatDomandaIrrigua,
  CatDomandeIrrigueRuoloReconciliation,
  CatDomandeIrrigueSummary,
} from "@/types/catasto";

function parseYear(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 1900 ? parsed : undefined;
}

export default function CatastoDomandeIrriguePage() {
  const [anno, setAnno] = useState("2026");
  const [search, setSearch] = useState("");
  const [stato, setStato] = useState("");
  const [summary, setSummary] = useState<CatDomandeIrrigueSummary | null>(null);
  const [items, setItems] = useState<CatDomandaIrrigua[]>([]);
  const [total, setTotal] = useState(0);
  const [reconciliation, setReconciliation] = useState<CatDomandeIrrigueRuoloReconciliation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione non disponibile. Effettua nuovamente l'accesso.");
      return;
    }
    const parsedAnno = parseYear(anno);
    setBusy(true);
    setError(null);
    try {
      const [summaryPayload, listPayload, reconciliationPayload] = await Promise.all([
        catastoGetDomandeIrrigueSummary(token, { anno: parsedAnno }),
        catastoListDomandeIrrigue(token, {
          anno: parsedAnno,
          stato: stato.trim() || undefined,
          search: search.trim() || undefined,
          limit: PAGE_LIMIT,
          offset: 0,
        }),
        catastoGetDomandeIrrigueRuoloReconciliation(token, { anno: parsedAnno, limit: 25 }),
      ]);
      setSummary(summaryPayload);
      setItems(listPayload.items);
      setTotal(listPayload.total);
      setReconciliation(reconciliationPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore caricamento domande irrigue.");
    } finally {
      setBusy(false);
    }
  }, [anno, search, stato]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <CatastoPage
      title="Domande irrigue"
      description="Consultazione delle domande irrigue importate da Capacitas e confronto con particelle a ruolo."
      breadcrumb="Catasto / Domande irrigue"
      requiredModule="catasto"
    >
      <div className="space-y-6">
        <DomandeIrrigueHero busy={busy} onLoad={load} summary={summary} />

        <DomandeIrrigueFilters
          anno={anno}
          busy={busy}
          error={error}
          onLoad={load}
          search={search}
          setAnno={setAnno}
          setSearch={setSearch}
          setStato={setStato}
          stato={stato}
        />

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <DomandeIrrigueList items={items} total={total} />

          <aside className="space-y-6">
            <RuoloReconciliationPanel reconciliation={reconciliation} />

            <StatoDistributionPanel summary={summary} />
          </aside>
        </div>
      </div>
    </CatastoPage>
  );
}
