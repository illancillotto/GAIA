"use client";

import { useEffect, useMemo, useState } from "react";

import { AnagraficaModulePage } from "@/components/utenze/anagrafica-module-page";
import {
  getUtenzeAnprConfig,
  getUtenzeAnprJobStatus,
  triggerUtenzeAnprJob,
  updateUtenzeAnprConfig,
} from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { AnprJobTriggerResult, AnprSyncConfig, AnprSyncConfigUpdateInput, CurrentUser } from "@/types/api";

import { AnprConfigFormCard, AnprJobStatusCard, type ConfigFormState } from "./anpr-config-panels";

const POLLING_INTERVAL_MS = 30_000;

const CONFIG_FORM_FIELDS: (keyof ConfigFormState)[] = [
  "max_calls_per_day",
  "job_enabled",
  "job_cron",
  "lookback_years",
  "retry_not_found_days",
];

function buildFormState(config: AnprSyncConfig): ConfigFormState {
  return {
    max_calls_per_day: config.max_calls_per_day,
    job_enabled: config.job_enabled,
    job_cron: config.job_cron,
    lookback_years: config.lookback_years,
    retry_not_found_days: config.retry_not_found_days,
  };
}

function isAdminRole(role: string): boolean {
  return role === "admin" || role === "super_admin";
}

export default function AnprConfigPage() {
  return (
    <AnagraficaModulePage
      title="Configurazione ANPR"
      description="Configurazione job PDND/ANPR e monitoraggio dell’ultima esecuzione."
      breadcrumb="Configurazione ANPR"
    >
      {({ token, currentUser }) => <AnprConfigWorkspace token={token} currentUser={currentUser} />}
    </AnagraficaModulePage>
  );
}

function AnprConfigWorkspace({ token, currentUser }: { token: string; currentUser: CurrentUser }) {
  const [config, setConfig] = useState<AnprSyncConfig | null>(null);
  const [formState, setFormState] = useState<ConfigFormState | null>(null);
  const [jobStatus, setJobStatus] = useState<AnprJobTriggerResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTriggering, setIsTriggering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const isAdmin = isAdminRole(currentUser.role);
  const jobEnabled = formState?.job_enabled ?? false;

  useEffect(() => {
    if (!isAdmin) {
      setIsLoading(false);
      return;
    }
    const currentToken = token;

    async function loadData() {
      try {
        const [nextConfig, nextJobStatus] = await Promise.all([
          getUtenzeAnprConfig(currentToken),
          getUtenzeAnprJobStatus(currentToken),
        ]);
        setConfig(nextConfig);
        setFormState(buildFormState(nextConfig));
        setJobStatus(nextJobStatus);
        setError(null);
      } catch (currentError) {
        setError(errorMessageOr(currentError, "Impossibile caricare la configurazione ANPR"));
      } finally {
        setIsLoading(false);
      }
    }

    void loadData();
  }, [isAdmin, token]);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    const currentToken = token;

    const intervalId = window.setInterval(() => {
      void getUtenzeAnprJobStatus(currentToken)
        .then((nextStatus) => {
          setJobStatus(nextStatus);
        })
        .catch(() => {
          // Keep the latest visible status when polling fails.
        });
    }, POLLING_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [isAdmin, token]);

  const isDirty = useMemo(() => {
    if (!config || !formState) {
      return false;
    }
    return CONFIG_FORM_FIELDS.some((field) => config[field] !== formState[field]);
  }, [config, formState]);

  function updateFormState(patch: Partial<ConfigFormState>) {
    setFormState((current) => (current ? { ...current, ...patch } : current));
  }

  async function refreshJobStatus() {
    const nextJobStatus = await getUtenzeAnprJobStatus(token);
    setJobStatus(nextJobStatus);
  }

  async function handleSave() {
    // The save button is disabled while formState is null, and formState never returns to null once loaded.
    const currentFormState = formState!;
    setIsSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const payload: AnprSyncConfigUpdateInput = {
        max_calls_per_day: currentFormState.max_calls_per_day,
        job_enabled: currentFormState.job_enabled,
        job_cron: currentFormState.job_cron.trim(),
        lookback_years: currentFormState.lookback_years,
        retry_not_found_days: currentFormState.retry_not_found_days,
      };
      const nextConfig = await updateUtenzeAnprConfig(token, payload);
      setConfig(nextConfig);
      setFormState(buildFormState(nextConfig));
      setSaveMessage("Configurazione ANPR aggiornata.");
    } catch (currentError) {
      setError(errorMessageOr(currentError, "Impossibile salvare la configurazione ANPR"));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleTrigger() {
    setIsTriggering(true);
    setError(null);
    setSaveMessage(null);
    try {
      const result = await triggerUtenzeAnprJob(token);
      setJobStatus(result);
      setSaveMessage("Job ANPR avviato.");
      await refreshJobStatus();
    } catch (currentError) {
      setError(errorMessageOr(currentError, "Impossibile avviare il job ANPR"));
    } finally {
      setIsTriggering(false);
    }
  }

  if (!isAdmin) {
    return (
      <article className="panel-card border border-red-100 bg-red-50/60">
        <p className="text-sm font-medium text-red-700">Accesso non autorizzato</p>
        <p className="mt-1 text-sm text-red-600">Solo gli amministratori possono gestire la configurazione ANPR.</p>
      </article>
    );
  }

  return (
    <>
            {error ? (
              <article className="panel-card border border-red-100 bg-red-50/60">
                <p className="text-sm font-medium text-red-700">Errore configurazione</p>
                <p className="mt-1 text-sm text-red-600">{error}</p>
              </article>
            ) : null}

            {saveMessage ? (
              <article className="panel-card border border-emerald-100 bg-emerald-50/70">
                <p className="text-sm font-medium text-emerald-800">{saveMessage}</p>
              </article>
            ) : null}

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
              <AnprConfigFormCard
                config={config}
                formState={formState}
                jobEnabled={jobEnabled}
                isDirty={isDirty}
                isLoading={isLoading}
                isSaving={isSaving}
                onUpdate={updateFormState}
                onSave={handleSave}
              />

              <AnprJobStatusCard
                jobStatus={jobStatus}
                jobEnabled={jobEnabled}
                isLoading={isLoading}
                isTriggering={isTriggering}
                onRefresh={refreshJobStatus}
                onTrigger={handleTrigger}
              />
            </div>
    </>
  );
}
