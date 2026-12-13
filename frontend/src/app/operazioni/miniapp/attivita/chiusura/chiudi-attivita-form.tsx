import Link from "next/link";

type ChiudiAttivitaFormProps = {
  selectedId: string;
  textNote: string;
  setTextNote: (value: string) => void;
  submitForReview: boolean;
  setSubmitForReview: (value: boolean) => void;
  isSubmitting: boolean;
  feedback: string | null;
  error: string | null;
  submitLabel: string;
  handleSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
};

export function ChiudiAttivitaForm({
  selectedId,
  textNote,
  setTextNote,
  submitForReview,
  setSubmitForReview,
  isSubmitting,
  feedback,
  error,
  submitLabel,
  handleSubmit,
}: ChiudiAttivitaFormProps) {
  return (
    <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
      <label className="block">
        <span className="label-caption">Nota finale</span>
        <textarea className="form-control mt-2 min-h-28" value={textNote} onChange={(event) => setTextNote(event.target.value)} placeholder="Descrivi l'esito dell'attività" />
      </label>
      <label className="flex items-center gap-3 rounded-2xl border border-[#e6ebe5] bg-[#fbfcfa] px-4 py-3 text-sm text-gray-700">
        <input type="checkbox" checked={submitForReview} onChange={(event) => setSubmitForReview(event.target.checked)} />
        Invia per revisione al termine della chiusura
      </label>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {feedback ? <p className="text-sm text-emerald-700">{feedback}</p> : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary" disabled={isSubmitting || !selectedId}>
          {isSubmitting ? "Invio..." : submitLabel}
        </button>
        <Link href="/operazioni/miniapp/bozze" className="btn-secondary">
          Apri bozze locali
        </Link>
      </div>
    </form>
  );
}
