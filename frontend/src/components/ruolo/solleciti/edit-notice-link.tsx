import Link from "next/link";

export function EditNoticeLink({ itemId }: { itemId: string }) {
  return <Link className="btn-secondary" href={`/ruolo/tributi/solleciti/modifica/${itemId}`}>Modifica avviso</Link>;
}
