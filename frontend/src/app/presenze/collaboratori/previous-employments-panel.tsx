"use client";

import { useEffect, useState, type FormEvent } from "react";

import {
  linkPresenzePreviousEmployment,
  listPresenzeEmploymentProposals,
  type PresenzeEmployeeCode,
  type PresenzeEmploymentProposal,
} from "@/lib/api/presenze-previous-employments";
import { getStoredAccessToken } from "@/lib/auth";

function codeLabel(person: PresenzeEmployeeCode): string {
  return `${person.employee_code} (azienda ${person.company_code ?? "non indicata"})`;
}

function ProposalForm({
  proposal,
  onConfirm,
}: {
  proposal: PresenzeEmploymentProposal;
  onConfirm: (proposal: PresenzeEmploymentProposal, data: FormData) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const { successor, candidates } = proposal;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true);
    await onConfirm(proposal, data);
    setSaving(false);
  }

  return (
    <form
      aria-label={`Collega ${successor.name}`}
      className="grid gap-3 rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3 lg:grid-cols-[1fr_1fr_160px_160px_140px] lg:items-end"
      onSubmit={(event) => void submit(event)}
    >
      <div>
        <p className="font-medium text-gray-900">{successor.name}</p>
        <p className="text-xs text-gray-500">Nuova matricola {codeLabel(successor)}</p>
      </div>
      <label className="text-xs text-gray-500">
        Matricola precedente
        <select className="form-control" name="previous" required defaultValue={candidates.length === 1 ? candidates[0].id : ""}>
          <option value="">Scegli</option>
          {candidates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {codeLabel(candidate)}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-gray-500">
        Fine del precedente
        <input className="form-control" type="date" name="ended" required />
      </label>
      <label className="text-xs text-gray-500">
        Inizio del nuovo
        <input className="form-control" type="date" name="started" required defaultValue={proposal.successor_first_punch ?? ""} />
      </label>
      <button className="btn-primary" type="submit" disabled={saving}>
        Stessa persona
      </button>
    </form>
  );
}

export function PreviousEmploymentsPanel({ onLinked }: { onLinked: () => Promise<void> }) {
  const [proposals, setProposals] = useState<PresenzeEmploymentProposal[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    listPresenzeEmploymentProposals(token)
      .then(setProposals)
      .catch(() => setError("Elenco delle nuove matricole non disponibile."));
  }, []);

  async function confirm(proposal: PresenzeEmploymentProposal, data: FormData) {
    setError(null);
    try {
      await linkPresenzePreviousEmployment(getStoredAccessToken() ?? "", {
        previous_id: String(data.get("previous")),
        successor_id: proposal.successor.id,
        ended_on: String(data.get("ended")),
        successor_started_on: String(data.get("started")),
        reason: "Stessa persona, confermato dalla pagina Collaboratori",
      });
      setProposals((current) => current.filter((item) => item !== proposal));
      await onLinked();
    } catch (linkError) {
      setError(linkError instanceof Error ? linkError.message : "Collegamento non riuscito.");
    }
  }

  if (!proposals.length && !error) return null;
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Nuove matricole da collegare</p>
        <p className="section-copy">
          Hanno lo stesso nome di una persona già presente. Conferma solo se è la stessa persona con un nuovo rapporto di lavoro: le due matricole restano entrambe, con giornate e conteggi separati. Nel dubbio non confermare, potrebbe essere un omonimo.
        </p>
      </div>
      {error ? (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <div className="space-y-3">
        {proposals.map((proposal) => (
          <ProposalForm key={proposal.successor.id} proposal={proposal} onConfirm={confirm} />
        ))}
      </div>
    </article>
  );
}
