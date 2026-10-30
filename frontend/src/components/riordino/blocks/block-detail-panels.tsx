import type { ReactNode } from "react";

import { RiordinoStatusBadge } from "@/components/riordino/shared/status-badge";
import type {
  RiordinoBlockCoordinatorSummary,
  RiordinoBlockDetail,
  RiordinoBlockParcelSnapshot,
  RiordinoBlockWizard,
} from "@/types/riordino";

export type RiordinoBlockHeaderAction = {
  key: string;
  className: string;
  label: string;
  busyLabel: string;
  run: () => Promise<void>;
};

export type RiordinoBlockReviewStatus = "aligned" | "mismatch" | "resolved";

export type RiordinoBlockParcelHandlers = {
  onOpenGis: (snapshot: RiordinoBlockParcelSnapshot) => Promise<void>;
  onReview: (snapshot: RiordinoBlockParcelSnapshot, status: RiordinoBlockReviewStatus) => Promise<void>;
  onRequestVisura: (snapshot: RiordinoBlockParcelSnapshot) => Promise<void>;
  onSyncVisura: (snapshot: RiordinoBlockParcelSnapshot) => Promise<void>;
  onCompleteVisura: (snapshot: RiordinoBlockParcelSnapshot) => Promise<void>;
  onFailVisura: (snapshot: RiordinoBlockParcelSnapshot) => Promise<void>;
};

type CoordinatorCountGroup = "task_status_counts" | "sister_status_counts" | "review_status_counts";

const coordinatorStats: { label: string; group: CoordinatorCountGroup; status: string; tone: string }[] = [
  { label: "Task completati", group: "task_status_counts", status: "done", tone: "text-emerald-700" },
  { label: "Task bloccati", group: "task_status_counts", status: "blocked", tone: "text-amber-700" },
  { label: "Visure scaricate", group: "sister_status_counts", status: "downloaded", tone: "text-emerald-700" },
  { label: "Revisioni risolte", group: "review_status_counts", status: "resolved", tone: "text-emerald-700" },
];

function capacitasStatus(snapshot: RiordinoBlockParcelSnapshot): string {
  const status = snapshot.capacitas_payload_json?.["match_status"];
  return typeof status === "string" ? status : "not_checked";
}

export function RiordinoBlockHeader({
  block,
  operatorCount,
  actionBusy,
  actions,
}: {
  block: RiordinoBlockDetail;
  operatorCount: number;
  actionBusy: string | null;
  actions: RiordinoBlockHeaderAction[];
}) {
  const headerStats: { label: string; value: ReactNode; tone: string }[] = [
    { label: "Particelle AdE", value: block.parcel_count, tone: "text-gray-950" },
    { label: "Disallineamenti", value: block.mismatch_count, tone: "text-amber-700" },
    { label: "Coordinatore", value: <>#{block.coordinator_user_id}</>, tone: "text-gray-950" },
    { label: "Operatori", value: operatorCount, tone: "text-gray-950" },
  ];
  return (
    <section className="rounded-[32px] border border-[#d7e3d5] bg-gradient-to-br from-[#f7f3e7] via-white to-[#eef6ee] p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#617c55]">{block.code}</p>
          <h1 className="mt-2 text-2xl font-semibold text-gray-950">{block.title}</h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600">
            {block.description ?? "Blocco operativo per riordino fondiario catastale, generato da snapshot AdE."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions.map((action) => (
            <button key={action.key} type="button" className={action.className} disabled={actionBusy !== null} onClick={() => void action.run()}>
              {actionBusy === action.key ? action.busyLabel : action.label}
            </button>
          ))}
          <RiordinoStatusBadge value={block.status} />
        </div>
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {headerStats.map((stat) => (
          <div key={stat.label} className="rounded-2xl bg-white/80 px-4 py-3">
            <p className="text-xs text-gray-500">{stat.label}</p>
            <p className={`text-2xl font-semibold ${stat.tone}`}>{stat.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function RiordinoBlockCoordinatorPanel({ summary }: { summary: RiordinoBlockCoordinatorSummary | null }) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Coordinamento</p>
        <p className="section-copy">Vista sintetica per coordinatore: avanzamento task, stato operatori e ultime operazioni tracciate.</p>
      </div>
      {summary ? (
        <div className="space-y-5">
          <div className="grid gap-3 md:grid-cols-4">
            {coordinatorStats.map((stat) => (
              <div key={stat.label} className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
                <p className="text-xs text-gray-500">{stat.label}</p>
                <p className={`text-2xl font-semibold ${stat.tone}`}>{summary[stat.group][stat.status] ?? 0}</p>
              </div>
            ))}
          </div>
          <div className="overflow-hidden rounded-2xl border border-gray-200">
            <div className="grid grid-cols-[0.8fr_0.8fr_0.8fr_0.8fr_1fr] gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">
              <span>Utente</span>
              <span>Ruolo</span>
              <span>Revisioni</span>
              <span>Visure</span>
              <span>Ultima attività</span>
            </div>
            {summary.operators.map((operator) => (
              <div key={`${operator.user_id}-${operator.assignment_role}`} className="grid grid-cols-[0.8fr_0.8fr_0.8fr_0.8fr_1fr] gap-3 border-b border-gray-100 px-4 py-3 text-sm last:border-b-0">
                <span className="font-medium text-gray-950">#{operator.user_id}</span>
                <span>{operator.assignment_role}</span>
                <span>{operator.reviewed_count}</span>
                <span>{operator.sister_completed_count}/{operator.sister_requested_count}</span>
                <span className="text-gray-500">{operator.last_activity_at ? new Date(operator.last_activity_at).toLocaleString("it-IT") : "—"}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-gray-500">Vista coordinatore disponibile solo per admin e coordinatore assegnato.</p>
      )}
    </article>
  );
}

export function RiordinoBlockWizardPanel({
  wizard,
  actionError,
  actionMessage,
}: {
  wizard: RiordinoBlockWizard | null;
  actionError: string | null;
  actionMessage: string | null;
}) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Procedura guidata operatore</p>
        <p className="section-copy">Task derivati dagli snapshot: confronto AdE/Capacitas, richiesta visura Sister e risoluzione disallineamenti.</p>
      </div>
      {actionError ? <p className="mb-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{actionError}</p> : null}
      {actionMessage ? <p className="mb-3 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{actionMessage}</p> : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {(wizard?.tasks ?? []).map((task) => (
          <div key={task.code} className="rounded-2xl border border-gray-100 bg-white px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">{task.phase} · {task.assignee_hint}</p>
                <p className="mt-1 text-sm font-medium text-gray-950">{task.title}</p>
                {task.blocking_reason ? <p className="mt-1 text-xs text-amber-700">{task.blocking_reason}</p> : null}
              </div>
              <RiordinoStatusBadge value={task.status} />
            </div>
          </div>
        ))}
        {wizard && wizard.tasks.length === 0 ? <p className="text-sm text-gray-500">Nessun task disponibile.</p> : null}
      </div>
    </article>
  );
}

function RiordinoBlockRowButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="btn-secondary whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50"
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function RiordinoBlockParcelRow({
  snapshot,
  actionBusy,
  handlers,
}: {
  snapshot: RiordinoBlockParcelSnapshot;
  actionBusy: string | null;
  handlers: RiordinoBlockParcelHandlers;
}) {
  const followUpReview =
    snapshot.cat_particella_match_status === "matched"
      ? ({ status: "resolved", label: "Risolvi" } as const)
      : ({ status: "mismatch", label: "Disall." } as const);
  return (
    <div className="grid grid-cols-[1.2fr_0.8fr_0.8fr_0.8fr_0.8fr_auto] gap-3 border-b border-gray-100 px-4 py-3 text-sm last:border-b-0">
      <div>
        <p className="font-medium text-gray-950">
          Fg.{snapshot.foglio ?? "—"} Part.{snapshot.particella ?? "—"}
        </p>
        <p className="mt-1 text-xs text-gray-500">{snapshot.national_cadastral_reference}</p>
      </div>
      <RiordinoStatusBadge value={snapshot.cat_particella_match_status} />
      <RiordinoStatusBadge value={capacitasStatus(snapshot)} />
      <RiordinoStatusBadge value={snapshot.operator_review_status} />
      <RiordinoStatusBadge value={snapshot.sister_visura_status} />
      <div className="flex flex-wrap justify-end gap-2">
        <RiordinoBlockRowButton disabled={!snapshot.cat_particella_id || actionBusy !== null} onClick={() => void handlers.onOpenGis(snapshot)}>
          Mappa
        </RiordinoBlockRowButton>
        <RiordinoBlockRowButton disabled={actionBusy !== null} onClick={() => void handlers.onReview(snapshot, "aligned")}>
          Allinea
        </RiordinoBlockRowButton>
        <RiordinoBlockRowButton disabled={actionBusy !== null} onClick={() => void handlers.onReview(snapshot, followUpReview.status)}>
          {followUpReview.label}
        </RiordinoBlockRowButton>
        <RiordinoBlockRowButton disabled={actionBusy !== null || !snapshot.foglio || !snapshot.particella} onClick={() => void handlers.onRequestVisura(snapshot)}>
          Richiedi
        </RiordinoBlockRowButton>
        <RiordinoBlockRowButton disabled={actionBusy !== null || snapshot.sister_visura_status === "not_requested"} onClick={() => void handlers.onSyncVisura(snapshot)}>
          Sync
        </RiordinoBlockRowButton>
        <RiordinoBlockRowButton disabled={actionBusy !== null} onClick={() => void handlers.onCompleteVisura(snapshot)}>
          Scaricata
        </RiordinoBlockRowButton>
        <RiordinoBlockRowButton disabled={actionBusy !== null} onClick={() => void handlers.onFailVisura(snapshot)}>
          Fallita
        </RiordinoBlockRowButton>
      </div>
    </div>
  );
}

export function RiordinoBlockParcelsPanel({
  snapshots,
  gisError,
  actionBusy,
  handlers,
}: {
  snapshots: RiordinoBlockParcelSnapshot[];
  gisError: string | null;
  actionBusy: string | null;
  handlers: RiordinoBlockParcelHandlers;
}) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Particelle del blocco</p>
        <p className="section-copy">Snapshot creato da Agenzia delle Entrate, confronto con Catasto consortile/Capacitas e stato visura Sister.</p>
      </div>
      {gisError ? <p className="mb-3 text-sm text-amber-700">{gisError}</p> : null}
      <div className="overflow-hidden rounded-2xl border border-gray-200">
        <div className="grid grid-cols-[1.2fr_0.8fr_0.8fr_0.8fr_0.8fr_auto] gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">
          <span>Particella AdE</span>
          <span>Catasto</span>
          <span>Capacitas</span>
          <span>Revisione</span>
          <span>Sister</span>
          <span>Azioni</span>
        </div>
        {snapshots.map((snapshot) => (
          <RiordinoBlockParcelRow key={snapshot.id} snapshot={snapshot} actionBusy={actionBusy} handlers={handlers} />
        ))}
      </div>
    </article>
  );
}

export function RiordinoBlockAuditPanel({ events }: { events: RiordinoBlockDetail["events"] }) {
  return (
    <article className="panel-card">
      <p className="section-title">Audit blocco</p>
      <div className="mt-4 space-y-3">
        {events.length === 0 ? (
          <p className="text-sm text-gray-500">Nessun evento disponibile.</p>
        ) : (
          events.map((event) => (
            <div key={event.id} className="rounded-xl border border-gray-100 px-4 py-3">
              <p className="text-sm font-medium text-gray-900">{event.event_type}</p>
              <p className="mt-1 text-xs text-gray-500">{new Date(event.created_at).toLocaleString("it-IT")}</p>
            </div>
          ))
        )}
      </div>
    </article>
  );
}
