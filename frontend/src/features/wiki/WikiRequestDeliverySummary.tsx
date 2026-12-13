type Props = {
  externalTicketKey: string | null;
  externalTicketUrl: string | null;
  deliveryStatus: string | null;
};

export function WikiRequestDeliverySummary({ externalTicketKey, externalTicketUrl, deliveryStatus }: Props) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm text-gray-700">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Ticket esterno</p>
        <p className="mt-2 break-words">{externalTicketKey || "n/d"}</p>
      </div>
      <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm text-gray-700 md:col-span-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">URL ticket</p>
        {externalTicketUrl ? (
          <a href={externalTicketUrl} target="_blank" rel="noreferrer" className="mt-2 block break-all text-[#1D4E35] underline underline-offset-2">
            {externalTicketUrl}
          </a>
        ) : (
          <p className="mt-2 break-all">n/d</p>
        )}
      </div>
      <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm text-gray-700">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Delivery</p>
        <p className="mt-2 break-words">{deliveryStatus || "n/d"}</p>
      </div>
    </div>
  );
}
