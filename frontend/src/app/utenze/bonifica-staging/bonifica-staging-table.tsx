import Link from "next/link";

import { formatDateTime } from "@/lib/presentation";
import type { BonificaUserStaging } from "@/types/api";

function displayName(item: BonificaUserStaging): string {
  const parts = [item.last_name, item.first_name].filter(Boolean);
  if (parts.length > 0) return parts.join(" ");
  return item.business_name ?? item.username ?? item.email ?? String(item.wc_id);
}

export function BonificaStagingTable({
  items,
  selectedIds,
  toggleAll,
  toggleRow,
}: {
  items: BonificaUserStaging[];
  selectedIds: string[];
  toggleAll: () => void;
  toggleRow: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white">
      <table className="data-table">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#1D4E35]"
                checked={selectedIds.length === items.length}
                onChange={toggleAll}
              />
            </th>
            <th>Nome</th>
            <th>CF/PIVA</th>
            <th>Email</th>
            <th>Stato</th>
            <th>Match</th>
            <th>Sync</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#1D4E35]"
                  checked={selectedIds.includes(item.id)}
                  onChange={() => toggleRow(item.id)}
                />
              </td>
              <td className="min-w-[16rem]">
                <Link className="font-medium text-[#1D4E35] hover:text-[#143726]" href={`/utenze/bonifica-staging/${item.id}`}>
                  {displayName(item)}
                </Link>
                <div className="mt-1 text-xs text-gray-400">wc_id: {item.wc_id}</div>
              </td>
              <td className="text-sm text-gray-600">{item.tax ?? "—"}</td>
              <td className="text-sm text-gray-600">{item.email ?? "—"}</td>
              <td className="text-sm text-gray-600">{item.review_status}</td>
              <td className="text-sm text-gray-600">
                {item.matched_subject_display_name ? (
                  <Link className="text-[#1D4E35] hover:text-[#143726]" href={`/utenze/${item.matched_subject_id}`}>
                    {item.matched_subject_display_name}
                  </Link>
                ) : (
                  "—"
                )}
              </td>
              <td className="text-sm text-gray-600">{formatDateTime(item.wc_synced_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
