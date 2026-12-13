"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";

import { useRequestedItem } from "../directory-ui";
import { OperatorDrawer } from "./operator-drawer";
import { emptyFilters, filterOperators } from "./operator-model";
import { OperatorsDirectory } from "./operators-directory";
import { useOperatorsDirectory } from "./use-operators";
import { ProtectedPage } from "@/components/app/protected-page";

function OperatorsDashboard() {
  const { catalogs, rows, access, resolveLinks, loading, error } = useOperatorsDirectory();
  const [filters, setFilters] = useState(emptyFilters);
  const [openId, setOpenId] = useState<string | null>(null);
  const deferredFilters = useDeferredValue(filters);
  const matches = useMemo(() => filterOperators(rows, deferredFilters), [rows, deferredFilters]);
  const selected = rows.find(({ operator }) => operator.id === openId);
  useRequestedItem("operatorId", catalogs.operators, setOpenId);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="page-heading">Cruscotto operatori (Dati WhiteCompany)</h2>
          <p className="mt-1 text-sm text-gray-500">Cerca un operatore e aprilo per vedere accessi, giornaliere, mezzi, dotazioni e rete.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn-secondary" href="/presenze/anomalie">Anomalie giornaliere</Link>
          <Link className="btn-secondary" href="/operazioni/operatori">Gestione operatori</Link>
        </div>
      </div>
      {error ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</p> : null}
      <OperatorsDirectory rows={rows} matches={matches} filters={filters} loading={loading} onChange={setFilters} onOpen={setOpenId} />
      {selected
        ? <OperatorDrawer key={selected.operator.id} row={selected} access={access} resolveLinks={resolveLinks} onClose={() => setOpenId(null)} />
        : null}
    </>
  );
}

export default function OperatoriCruscottoPage() {
  return (
    <ProtectedPage
      title="Cruscotto operatori (Dati WhiteCompany)"
      description="Accessi, giornaliere, mezzi, dotazioni e rete per operatore."
      breadcrumb="Amministrazione"
      hideContentHeader
      requiredModule="accessi" requiredRoles={["admin", "super_admin"]}
    >
      <OperatorsDashboard />
    </ProtectedPage>
  );
}
