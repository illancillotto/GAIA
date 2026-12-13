import { OperazioniListLink } from "@/components/operazioni/collection-layout";

export type ActivityItem = {
  id: string;
  status?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
};

export type ReportItem = {
  id: string;
  title?: string | null;
  report_number?: string | null;
  status?: string | null;
  created_at?: string | null;
};

export type CaseItem = {
  id: string;
  case_number?: string | null;
  title?: string | null;
  status?: string | null;
  created_at?: string | null;
};

const activityStatusLabels: Record<string, string> = {
  in_progress: "In corso",
  submitted: "In revisione",
  approved: "Approvata",
  rejected: "Respinta",
};

const caseStatusLabels: Record<string, string> = {
  open: "Aperta",
  assigned: "Assegnata",
  acknowledged: "Presa in carico",
  in_progress: "In lavorazione",
  resolved: "Risolta",
  closed: "Chiusa",
};

export function renderActivityLink(activity: ActivityItem) {
  return (
    <OperazioniListLink
      key={activity.id}
      href={`/operazioni/attivita/${activity.id}?context=miniapp`}
      title={`Attività ${activity.id.slice(0, 8)}…`}
      meta={activity.started_at ? `Avviata il ${new Date(activity.started_at).toLocaleString("it-IT")}` : "Avvio non disponibile"}
      status={activityStatusLabels[String(activity.status ?? "")] || String(activity.status ?? "In corso")}
      statusTone="bg-amber-50 text-amber-700"
    />
  );
}

export function renderReportLink(report: ReportItem) {
  return (
    <OperazioniListLink
      key={report.id}
      href={`/operazioni/segnalazioni/${report.id}?context=miniapp`}
      title={String(report.title ?? "Segnalazione")}
      meta={`${String(report.report_number ?? "Numero non disponibile")}${report.created_at ? ` · ${new Date(report.created_at).toLocaleDateString("it-IT")}` : ""}`}
      status={String(report.status ?? "Registrata")}
      statusTone="bg-sky-50 text-sky-700"
    />
  );
}

export function renderCaseLink(item: CaseItem) {
  return (
    <OperazioniListLink
      key={item.id}
      href={`/operazioni/pratiche/${item.id}?context=miniapp`}
      title={String(item.title ?? item.case_number ?? "Pratica")}
      meta={`${String(item.case_number ?? "Numero non disponibile")}${item.created_at ? ` · ${new Date(item.created_at).toLocaleDateString("it-IT")}` : ""}`}
      status={caseStatusLabels[String(item.status ?? "")] || String(item.status ?? "Assegnata")}
      statusTone="bg-rose-50 text-rose-700"
    />
  );
}
