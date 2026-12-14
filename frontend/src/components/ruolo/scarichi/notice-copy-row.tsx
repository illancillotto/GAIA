"use client";

import { useState } from "react";

import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { NoticeRecipientCopy } from "./notice-recipient-copy";
import type { Access, Command } from "./shared";

/** Where the notice stands among the recipient copies: a copy, or an original they replaced. */
export function CopyBadge({ notice }: { notice: ScarichiNotice }) {
  if (notice.copy_of_id) return <small className="block font-medium text-[#315447]">Copia per destinatario</small>;
  if (notice.replaced_at) return <small className="block font-medium text-amber-800">Sostituito dalle copie</small>;
  return null;
}

/** The notice number; a copy sits indented under its original. */
export function NoticeNumberCell({ notice }: { notice: ScarichiNotice }) {
  return <td className={notice.copy_of_id ? "pl-6" : undefined}>{notice.notice_number ?? "—"}<CopyBadge notice={notice} /></td>;
}

/** «Modifica destinatario» on a final original: Utenze chooses the recipient of the copy. */
export function RecipientCopyAction({ notice, access, command }: { notice: ScarichiNotice; access: Access; command: Command }) {
  const [open, setOpen] = useState(false);
  if (!access.canApprove || notice.status !== "final" || notice.copy_of_id) return null;
  if (!access.canUseUtenze) return <small className="block text-slate-500">Serve l&apos;accesso a Utenze per modificare il destinatario.</small>;
  return <div className="mt-2">
    <button type="button" className="btn-secondary" aria-expanded={open} disabled={command.busy} onClick={() => setOpen(!open)}>
      {notice.replaced_at ? "Aggiungi un destinatario" : "Modifica destinatario"}
    </button>
    {open && <NoticeRecipientCopy token={access.token} noticeId={notice.id}
      onSaved={() => void command.run(async () => undefined)} onClose={() => setOpen(false)} />}
  </div>;
}
