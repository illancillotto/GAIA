"use client";

import { type ReactNode, useState } from "react";

import { updateRegisteredMailCategory } from "@/lib/registered-mail-api";
import type { CategorizedRegisteredMail, RegisteredMailCategoryRequest } from "@/types/registered-mail-category";

const RIORDINO = "riordino_fondiario" as const;

type Props = {
  canEdit: boolean;
  mail: CategorizedRegisteredMail;
  token: string | null;
  onChanged: () => void;
};

/** Classified mails are not tax reminders: they never count as anomalies. */
export function isAnomaly(mail: CategorizedRegisteredMail): boolean {
  return !mail.category && (mail.match_status !== "matched" || Boolean(mail.anomaly_key));
}

/** Badge and category action; the association slot is hidden for classified mails. */
export function RegisteredMailCategoryControls({ association, ...props }: Props & { association: ReactNode }) {
  return (
    <>
      <RegisteredMailCategoryBadge mail={props.mail} />
      {props.mail.category ? null : association}
      <RegisteredMailCategoryAction {...props} />
    </>
  );
}

export function RegisteredMailCategoryBadge({ mail }: { mail: CategorizedRegisteredMail }) {
  if (mail.category !== RIORDINO) return null;
  return (
    <span className="mt-2 inline-block rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">
      Riordino fondiario
    </span>
  );
}

export function RegisteredMailCategoryAction({ canEdit, mail, token, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!canEdit || !token || (!mail.category && mail.avviso_id)) return null;

  async function submit(payload: Omit<RegisteredMailCategoryRequest, "reason">, reason: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await updateRegisteredMailCategory(token as string, { ...payload, reason });
      onChanged();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Categoria non aggiornata");
    } finally {
      setBusy(false);
    }
  }

  const button = "font-semibold text-[#1D4E35] hover:underline disabled:opacity-50";
  return (
    <div className="mt-2 flex flex-wrap gap-3 text-xs">
      {mail.category ? (
        <button
          className={button}
          disabled={busy}
          onClick={() => void submit({ mail_ids: [mail.id], category: null }, "Categoria Riordino rimossa dall'operatore")}
          type="button"
        >
          Togli categoria Riordino
        </button>
      ) : (
        <>
          <button
            className={button}
            disabled={busy}
            onClick={() => void submit({ mail_ids: [mail.id], category: RIORDINO }, "Raccomandata del Riordino fondiario")}
            type="button"
          >
            Segna come Riordino
          </button>
          <button
            className={button}
            disabled={busy}
            onClick={() =>
              void submit(
                { shipment_ids: [mail.source_shipment_id], category: RIORDINO },
                `Spedizione ${mail.source_shipment_id} del Riordino fondiario`,
              )
            }
            type="button"
          >
            Segna l&apos;intera spedizione
          </button>
        </>
      )}
      {error ? (
        <p className="w-full text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
