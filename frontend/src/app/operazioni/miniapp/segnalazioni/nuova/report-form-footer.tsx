import Link from "next/link";

export function ReportFormFooter({
  error,
  feedback,
  isSubmitting,
  submitLabel,
}: {
  error: string | null;
  feedback: string | null;
  isSubmitting: boolean;
  submitLabel: string;
}) {
  return (
    <>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {feedback ? <p className="text-sm text-emerald-700">{feedback}</p> : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary" disabled={isSubmitting}>
          {isSubmitting ? "Invio..." : submitLabel}
        </button>
        <Link href="/operazioni/miniapp/bozze" className="btn-secondary">
          Apri bozze locali
        </Link>
      </div>
    </>
  );
}
