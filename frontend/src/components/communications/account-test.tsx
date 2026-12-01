import { useState, type ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { AlertTriangleIcon, CheckIcon, CloseIcon, RefreshIcon } from "@/components/ui/icons";
import { communications } from "@/lib/communications-api";

type TestJob = { id: string; created_at: string; state: string };
export type AccountTests = Record<string, TestJob>;

type Appearance = { label: string; tone: ComponentProps<typeof Badge>["variant"]; icon?: typeof CheckIcon; animated?: boolean };
const states: Record<string, Appearance> = {
  idle: { label: "Da verificare", tone: "neutral" },
  requesting: { label: "Richiesta in corso", tone: "info", icon: RefreshIcon, animated: true },
  pending: { label: "Test in coda", tone: "warning" },
  processing: { label: "Verifica in corso", tone: "info", icon: RefreshIcon, animated: true },
  done: { label: "Test riuscito", tone: "success", icon: CheckIcon },
  failed: { label: "Test fallito", tone: "danger", icon: AlertTriangleIcon },
  cancelled: { label: "Test annullato", tone: "neutral", icon: CloseIcon },
};
const unknown: Appearance = { label: "Esito non disponibile", tone: "neutral" };
const time = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Rome",
});

function latestJob(monitor: TestJob | undefined, requested: TestJob | null) {
  if (!monitor) return requested;
  if (!requested || monitor.id === requested.id) return monitor;
  return Date.parse(monitor.created_at) >= Date.parse(requested.created_at) ? monitor : requested;
}

export function AccountTest({ token, account, latest, busy }: {
  token: string; account: { id: string; name: string }; latest?: TestJob; busy: boolean;
}) {
  const [requested, setRequested] = useState<TestJob | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const job = latestJob(latest, requested);
  async function start() {
    setSubmitting(true);
    setError("");
    try {
      setRequested(await communications<TestJob>(token, `/accounts/${account.id}/test`, {}));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Richiesta del test non confermata");
    } finally {
      setSubmitting(false);
    }
  }
  return <div className="flex min-w-36 flex-col items-start gap-1.5 py-2">
    <button className="btn-secondary" disabled={busy || submitting || ["pending", "processing"].includes(job?.state ?? "")} onClick={() => void start()}>
      Test SMTP e IMAP
    </button>
    <TestStatus job={job} name={account.name} submitting={submitting} />
    {error && <p role="alert" className="rounded-lg bg-red-50 px-2 py-1 text-xs font-medium text-red-800">{error}</p>}
  </div>;
}

function TestStatus({ job, name, submitting }: { job: TestJob | null; name: string; submitting: boolean }) {
  const phase = submitting ? "requesting" : job?.state ?? "idle";
  return <div role="status" aria-live="polite" aria-atomic="true" className="space-y-1">
      <TestBadge phase={phase} name={name} />
      {job && !submitting && <p className="text-xs tabular-nums text-slate-600">
        Richiesto il <time dateTime={job.created_at}>{time.format(new Date(job.created_at))}</time>
      </p>}
    </div>;
}

function TestBadge({ phase, name }: { phase: string; name: string }) {
  const { label, tone, icon: Icon, animated } = states[phase] ?? unknown;
  return <Badge variant={tone} className="gap-1.5 px-2.5 py-1 font-semibold">
    {Icon
      ? <Icon className={`h-3.5 w-3.5 shrink-0 ${animated ? "motion-safe:animate-spin" : ""}`} />
      : <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}
    <span className="sr-only">{name}. </span><span>{label}</span>
  </Badge>;
}
