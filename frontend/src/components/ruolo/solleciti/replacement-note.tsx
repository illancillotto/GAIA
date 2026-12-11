import type { WorkspaceReplacement } from "@/lib/ruolo-solleciti-workspace-api";

/** Tells the operator that a retired notice now reaches a new recipient. */
export function ReplacementNote({ replacement }: { replacement?: WorkspaceReplacement | null }) {
  if (!replacement) return null;
  const recipients = replacement.recipients.length > 0 ? replacement.recipients.join(", ") : "nessuna copia attiva";
  const target = replacement.cumulative ? `nel cumulativo ${replacement.number}` : `con l'avviso ${replacement.number}`;
  return <span className="mt-1 block break-words rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-xs text-sky-900">Modificato con nuovo intestatario: {recipients} {target}</span>;
}
