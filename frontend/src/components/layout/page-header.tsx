import type { ReactNode } from "react";

/**
 * Intestazione unica delle pagine: un titolo, una frase e al massimo un'azione principale.
 * Sostituisce titolo ripetuto nella barra in alto, sottotitolo e riquadro introduttivo.
 */
export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="page-heading">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-gray-500">{description}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
