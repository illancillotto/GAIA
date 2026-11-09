import type { ReactNode } from "react";

import { summarizeProviderPool } from "@/components/elaborazioni/settings-provider-pool";
import { LockIcon } from "@/components/ui/icons";
import { formatDateTime } from "@/lib/presentation";
import type {
  BonificaOristaneseCredential,
  CapacitasCredential,
  ElaborazioneCredentialTestResult,
} from "@/types/api";

type ProviderPoolSummary = ReturnType<typeof summarizeProviderPool>;

export function StatCard({
  eyebrow,
  value,
  description,
  tone = "default",
  compact = false,
}: {
  eyebrow: string;
  value: string | number;
  description: string;
  tone?: "default" | "success" | "warning";
  compact?: boolean;
}) {
  const toneClasses =
    tone === "success"
      ? "border-emerald-200/70 bg-emerald-50/80"
      : tone === "warning"
        ? "border-amber-200/80 bg-amber-50/80"
        : "border-white/70 bg-white/75";

  return (
    <div className={`rounded-2xl border backdrop-blur ${compact ? "p-3" : "p-4"} ${toneClasses}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500">{eyebrow}</p>
      <p className={`${compact ? "mt-2 text-xl" : "mt-3 text-2xl"} font-semibold text-gray-900`}>{value}</p>
      <p className={`${compact ? "mt-1.5 leading-5" : "mt-2 leading-6"} text-sm text-gray-600`}>{description}</p>
    </div>
  );
}

export function StatusBanner({
  tone,
  title,
  description,
  compact = false,
}: {
  tone: "danger" | "success" | "warning" | "info";
  title: string;
  description: string;
  compact?: boolean;
}) {
  const toneClasses =
    tone === "danger"
      ? "border-red-200 bg-red-50 text-red-800"
      : tone === "success"
        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
        : tone === "warning"
          ? "border-amber-200 bg-amber-50 text-amber-900"
          : "border-sky-200 bg-sky-50 text-sky-800";

  return (
    <div className={`rounded-2xl border ${compact ? "px-4 py-2.5" : "px-4 py-3"} ${toneClasses}`}>
      <p className="text-sm font-semibold">{title}</p>
      <p className={`${compact ? "mt-1 leading-5" : "mt-1 leading-6"} text-sm`}>{description}</p>
    </div>
  );
}

export function SettingsWorkspaceHero({
  embedded,
  alerts,
  children,
}: {
  embedded: boolean;
  alerts: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`overflow-hidden rounded-[28px] border border-[#d8dfd3] bg-[radial-gradient(circle_at_top_left,_rgba(212,231,220,0.95),_rgba(248,246,238,0.92)_55%,_rgba(255,255,255,0.98)_100%)] shadow-panel ${embedded ? "p-5" : "p-6"}`}>
      <div className={`grid xl:grid-cols-[1.15fr,0.85fr] ${embedded ? "gap-4" : "gap-6"}`}>
        <div>
          <div className={`inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/70 font-semibold uppercase tracking-[0.22em] text-[#1D4E35] ${embedded ? "px-3 py-1 text-[10px]" : "px-3 py-1 text-[11px]"}`}>
            <LockIcon className="h-3.5 w-3.5" />
            {embedded ? "Credenziali" : "Stitch-style workspace"}
          </div>
          <h3
            className={`max-w-2xl font-semibold tracking-tight text-[#183325] ${
              embedded ? "mt-2 text-xl leading-snug" : "mt-4 text-3xl"
            }`}
          >
            {embedded ? "Credenziali" : "Credenziali elaborazioni ripensate come console unica per accesso, verifica e rotazione operativa."}
          </h3>
          {!embedded ? (
            <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-600">
              La pagina ora separa meglio SISTER, Bonifica Oristanese e Capacitas, mette in evidenza lo stato reale del modulo e concentra i controlli frequenti nella parte alta della schermata.
            </p>
          ) : null}

          {children}
        </div>

        {alerts}
      </div>
    </section>
  );
}

export function SettingsPoolStatCards({
  embedded,
  sisterStateLabel,
  sisterStateDescription,
  hasSisterCredentials,
  activeBonificaCount,
  bonificaCredentials,
  bonificaPool,
  activeCapacitasCount,
  capacitasCredentials,
  capacitasPool,
  latestCapacitasUsage,
  latestBonificaUsage,
}: {
  embedded: boolean;
  sisterStateLabel: string;
  sisterStateDescription: string;
  hasSisterCredentials: boolean;
  activeBonificaCount: number;
  bonificaCredentials: BonificaOristaneseCredential[];
  bonificaPool: ProviderPoolSummary;
  activeCapacitasCount: number;
  capacitasCredentials: CapacitasCredential[];
  capacitasPool: ProviderPoolSummary;
  latestCapacitasUsage: string | undefined;
  latestBonificaUsage: string | undefined;
}) {
  return (
    <div className={`${embedded ? "mt-4 grid gap-3 sm:grid-cols-3" : "mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"}`}>
      <StatCard
        compact={embedded}
        eyebrow="SISTER"
        value={sisterStateLabel}
        description={sisterStateDescription}
        tone={hasSisterCredentials ? "success" : "default"}
      />
      <StatCard
        compact={embedded}
        eyebrow="Pool Bonifica"
        value={`${activeBonificaCount}/${bonificaCredentials.length}`}
        description={bonificaPool.description}
        tone={bonificaPool.tone}
      />
      <StatCard
        compact={embedded}
        eyebrow="Pool Capacitas"
        value={`${activeCapacitasCount}/${capacitasCredentials.length}`}
        description={capacitasPool.description}
        tone={capacitasPool.tone}
      />
      {!embedded ? (
        <StatCard
          compact={embedded}
          eyebrow="Ultima attivita"
          value={
            latestCapacitasUsage || latestBonificaUsage
              ? formatDateTime([latestCapacitasUsage, latestBonificaUsage].filter(Boolean).sort().at(-1)!)
              : "Nessun uso"
          }
          description="Ultimo utilizzo registrato dai provider esterni."
        />
      ) : null}
    </div>
  );
}

function ProviderFeedbackBanners({
  embedded,
  provider,
  error,
  statusMessage,
}: {
  embedded: boolean;
  provider: string;
  error: string | null;
  statusMessage: string | null;
}) {
  return (
    <>
      {error ? <StatusBanner compact={embedded} tone="danger" title={`Errore sezione ${provider}`} description={error} /> : null}
      {statusMessage ? (
        <StatusBanner compact={embedded} tone="success" title={`Aggiornamento ${provider}`} description={statusMessage} />
      ) : null}
    </>
  );
}

export function SettingsAlertsColumn({
  embedded,
  error,
  statusMessage,
  bonificaError,
  bonificaStatusMessage,
  capacitasError,
  capacitasStatusMessage,
}: {
  embedded: boolean;
  error: string | null;
  statusMessage: string | null;
  bonificaError: string | null;
  bonificaStatusMessage: string | null;
  capacitasError: string | null;
  capacitasStatusMessage: string | null;
}) {
  return (
    <div className={`grid self-start ${embedded ? "gap-2" : "gap-3"}`}>
      <ProviderFeedbackBanners embedded={embedded} provider="SISTER" error={error} statusMessage={statusMessage} />
      <ProviderFeedbackBanners embedded={embedded} provider="Bonifica" error={bonificaError} statusMessage={bonificaStatusMessage} />
      <ProviderFeedbackBanners embedded={embedded} provider="Capacitas" error={capacitasError} statusMessage={capacitasStatusMessage} />
      {!error && !statusMessage && !bonificaError && !bonificaStatusMessage && !capacitasError && !capacitasStatusMessage ? (
        <div className={`rounded-2xl border border-white/80 bg-white/70 text-sm text-gray-600 ${embedded ? "p-3 leading-5" : "p-4 leading-6"}`}>
          {embedded
            ? "Nessun alert aperto. Aggiorna le credenziali o lancia un test di connessione da questo workspace."
            : "Nessun alert aperto. Puoi aggiornare le credenziali, lanciare un test di connessione o gestire i pool esterni da questa stessa schermata."}
        </div>
      ) : null}
    </div>
  );
}

function formatTriState(value: boolean | null): string {
  return value == null ? "n/d" : value ? "si" : "no";
}

export function SisterTestOutcomeCard({
  embedded,
  testResult,
  testResultToneClassName,
  hasExistingSessionIssue,
}: {
  embedded: boolean;
  testResult: ElaborazioneCredentialTestResult;
  testResultToneClassName: string;
  hasExistingSessionIssue: boolean;
}) {
  return (
    <div className={`rounded-[24px] border ${embedded ? "px-4 py-3" : "px-4 py-4"} ${testResultToneClassName}`}>
      <p className="text-sm font-semibold">
        {["pending", "processing"].includes(testResult.status)
          ? "Test in lavorazione"
          : hasExistingSessionIssue
            ? "Sessione SISTER gia' attiva"
            : testResult.authenticated
              ? "Autenticazione confermata"
              : testResult.success
                ? "Portale raggiungibile"
                : "Test connessione fallito"}
      </p>
      <p className={`text-sm ${embedded ? "mt-1.5 leading-5" : "mt-2 leading-6"}`}>{testResult.message ?? "Richiesta inoltrata al worker elaborazioni."}</p>
      <p className={`${embedded ? "mt-2" : "mt-3"} text-[11px] uppercase tracking-[0.18em]`}>
        Stato: {testResult.status} · Modalita&apos;: {testResult.mode ?? "worker"} · Reachable:{" "}
        {formatTriState(testResult.reachable)} · Auth:{" "}
        {formatTriState(testResult.authenticated)}
      </p>
      {hasExistingSessionIssue ? (
        <div className={`rounded-2xl border border-amber-200/80 bg-white/75 px-3 text-sm text-amber-950 ${embedded ? "mt-2 py-2.5 leading-5" : "mt-3 py-3 leading-6"}`}>
          Chiudi eventuali sessioni SISTER aperte su altre postazioni, attendi qualche minuto e poi ripeti il test.
        </div>
      ) : null}
    </div>
  );
}
