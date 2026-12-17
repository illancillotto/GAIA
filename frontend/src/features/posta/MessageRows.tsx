import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { count, day, outcomeTone, receiptLabel } from "./presentation";
import type { MessageRow } from "./types";

type Props = {
  items: MessageRow[];
  mailboxNames: Map<string, string>;
  openId: string | null;
  chosen: Set<string>;
  onOpen: (id: string) => void;
  onChoose: (id: string) => void;
};

function Labels({ item }: { item: MessageRow }) {
  return <span className="flex flex-wrap gap-1">
    {item.kind === "email" && <Badge>Email</Badge>}
    {item.kind === "anomalia" && <Badge variant="warning">Anomalia PEC</Badge>}
    {item.kind === "ricevuta" && <Badge>{receiptLabel(item.receipt_type)}</Badge>}
    {item.outcome && <Badge variant={outcomeTone(item.outcome)}>{item.outcome}</Badge>}
    {item.attachment_count > 0 && <Badge>{count(item.attachment_count, "allegato", "allegati")}</Badge>}
    {item.purge_after && <Badge variant="danger">{`Eliminato per sempre il ${day(item.purge_after)}`}</Badge>}
  </span>;
}

/** Who, what and when, then the words found and where they are. */
export function MessageRows({ items, mailboxNames, openId, chosen, onOpen, onChoose }: Props) {
  return <ul aria-label="Messaggi" className="divide-y divide-gray-100">
    {items.map((item) => {
      const subject = item.subject || "(senza oggetto)";
      return <li key={item.id} className={cn("flex gap-3 px-4 py-3", openId === item.id ? "bg-[#EAF3E8]" : "hover:bg-gray-50")}>
        <input type="checkbox" className="mt-1" aria-label={`Seleziona ${subject}`} checked={chosen.has(item.id)} onChange={() => onChoose(item.id)} />
        <button type="button" aria-current={openId === item.id} className="min-w-0 flex-1 space-y-1 text-left" onClick={() => onOpen(item.id)}>
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-gray-600">{item.direction === "out" ? `A: ${item.recipients}` : item.sender}</span>
            <time className="shrink-0 text-xs text-gray-500" dateTime={item.sent_at}>{day(item.sent_at)}</time>
          </span>
          <span className="block font-medium text-gray-900 [overflow-wrap:anywhere]">{subject}</span>
          {item.preview.length > 0 && <span className="line-clamp-2 text-sm text-gray-600 [overflow-wrap:anywhere]">
            {item.preview.map((piece, index) => piece.hit ? <mark key={index} className="rounded bg-amber-200 px-0.5">{piece.text}</mark> : piece.text)}
          </span>}
          {item.found_in && <span className="block text-xs text-gray-500">Trovato nell&apos;allegato {item.found_in}</span>}
          <Labels item={item} />
          {mailboxNames.size > 1 && <span className="block text-xs text-gray-400">{mailboxNames.get(item.mailbox_id)}</span>}
        </button>
      </li>;
    })}
  </ul>;
}
