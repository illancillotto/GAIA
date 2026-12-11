"use client";

import Link from "next/link";
import { useCallback } from "react";
import { dotazioniApi } from "./api";
import { custodyDate, statusLabel, typeLabel } from "./presentation";
import type { Asset } from "./types";
import { useResource } from "./use-resource";

function AssetItem({ asset }: { asset: Asset }) {
  return (
    <li className="flex items-start justify-between gap-4 py-2.5 text-sm first:pt-0">
      <div className="min-w-0">
        <Link className="break-words font-medium text-[#1D4E35] hover:underline" href={`/dotazioni/assets/${asset.id}`}>{asset.asset_code} · {asset.name}</Link>
        <p className="mt-0.5 text-xs text-gray-500">{[typeLabel(asset.asset_type), asset.assigned_org_unit_name].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="shrink-0 text-right text-xs text-gray-600">
        <p>{asset.is_active ? statusLabel(asset.effective_status) : "Disattivato"}</p>
        <p>dal {custodyDate(asset.current_custody?.taken_at ?? null)}</p>
      </div>
    </li>
  );
}

function CustodyList({ userId }: { userId: number }) {
  const { loading, error, data } = useResource(useCallback(() => dotazioniApi.operatorAssets(userId), [userId]));
  return (
    <>
      {loading && <p>Caricamento dotazioni…</p>}
      {error && <p role="alert">{error}</p>}
      {data && <ul className="divide-y divide-gray-100">{data.items.map((asset) => <AssetItem key={asset.id} asset={asset} />)}</ul>}
      {data && <p>{data.total} dotazioni</p>}
    </>
  );
}

export function OperatorAssets({ userId }: { userId: number | null }) {
  return (
    <section className="space-y-3 text-sm text-gray-600">
      <h3 className="font-medium text-gray-700">Dotazioni in custodia</h3>
      {userId === null ? <p>Identità GAIA non collegata: custodie non consultabili.</p> : <CustodyList userId={userId} />}
    </section>
  );
}
