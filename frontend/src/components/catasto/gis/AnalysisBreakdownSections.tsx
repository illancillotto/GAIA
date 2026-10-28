import type { DistrettoAggr, FoglioAggr } from "@/types/gis";

export function formatNumber(value: number, digits = 1): string {
  return value.toLocaleString("it-IT", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function FoglioBreakdownSection({ items }: { items: FoglioAggr[] }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Per foglio</h3>
      <div className="overflow-hidden rounded-lg border border-gray-100 text-xs">
        <table className="w-full">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="px-2 py-1 text-left font-medium">Foglio</th>
              <th className="px-2 py-1 text-right font-medium">N.</th>
              <th className="px-2 py-1 text-right font-medium">Ha</th>
            </tr>
          </thead>
          <tbody>
            {items.slice(0, 8).map((item) => (
              <tr key={item.foglio} className="border-t border-gray-50">
                <td className="px-2 py-1 font-mono">{item.foglio}</td>
                <td className="px-2 py-1 text-right">{item.n_particelle.toLocaleString("it-IT")}</td>
                <td className="px-2 py-1 text-right">{formatNumber(item.superficie_ha)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {items.length > 8 ? (
        <p className="mt-1 text-center text-xs text-gray-400">Altri {items.length - 8} fogli non mostrati.</p>
      ) : null}
    </section>
  );
}

export function DistrettoBreakdownSection({ items }: { items: DistrettoAggr[] }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Per distretto</h3>
      <div className="space-y-1 text-xs">
        {items.map((item) => (
          <div key={item.num_distretto} className="flex items-center justify-between rounded bg-gray-50 px-2 py-1.5">
            <span>
              <span className="font-mono font-medium">{item.num_distretto}</span>
              {item.nome_distretto ? <span className="ml-1 text-gray-400">{item.nome_distretto}</span> : null}
            </span>
            <span className="text-gray-600">
              {item.n_particelle.toLocaleString("it-IT")} part. - {formatNumber(item.superficie_ha)} ha
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
