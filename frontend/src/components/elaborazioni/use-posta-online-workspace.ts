"use client";

import { FormEvent, useEffect, useState } from "react";

import {
  createPostaOnlineCredential,
  createPostaOnlineRegisteredMailJob,
  deletePostaOnlineCredential,
  listPostaOnlineCredentials,
  listPostaOnlineRegisteredMailJobs,
  rerunPostaOnlineRegisteredMailJob,
  testPostaOnlineCredential,
  updatePostaOnlineCredential,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { PostaOnlineCredential, PostaOnlineRegisteredMailSyncJob } from "@/types/api";

export type CredentialForm = {
  label: string;
  username: string;
  password: string;
  minDelayMs: string;
  maxDelayMs: string;
};

function latestDate(values: Array<string | null | undefined>): string | null {
  return values.filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
}

function createDefaultForm(): CredentialForm {
  return {
    label: "Poste Online",
    username: "",
    password: "",
    minDelayMs: "3500",
    maxDelayMs: "9000",
  };
}

function summarizePostaOnlineWorkspace(
  credentials: PostaOnlineCredential[],
  jobs: PostaOnlineRegisteredMailSyncJob[],
  form: CredentialForm,
  selectedCredentialId: string,
) {
  const activeCredentials = credentials.filter((credential) => credential.active);
  const warningCredentials = credentials.filter((credential) => Boolean(credential.last_error));
  const latestUsage = latestDate(credentials.map((credential) => credential.last_used_at));
  const latestRegisteredMailJob = jobs.find((job) => job.mode === "registered_mails") ?? null;
  const latestCredentialTest = jobs.find((job) => job.mode === "credential_test") ?? null;
  const canCreateCredential = form.label.trim() && form.username.trim() && form.password.trim();
  const selectedCredential = credentials.find((credential) => String(credential.id) === selectedCredentialId) ?? null;

  return {
    activeCredentials,
    warningCredentials,
    latestUsage,
    latestRegisteredMailJob,
    latestCredentialTest,
    canCreateCredential,
    selectedCredential,
  };
}

export type PostaOnlineWorkspaceState = ReturnType<typeof usePostaOnlineWorkspaceState>;

export function usePostaOnlineWorkspaceState() {
  const [credentials, setCredentials] = useState<PostaOnlineCredential[]>([]);
  const [jobs, setJobs] = useState<PostaOnlineRegisteredMailSyncJob[]>([]);
  const [form, setForm] = useState<CredentialForm>(() => createDefaultForm());
  const [selectedCredentialId, setSelectedCredentialId] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadData(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    try {
      const [credentialRows, jobRows] = await Promise.all([
        listPostaOnlineCredentials(token),
        listPostaOnlineRegisteredMailJobs(token),
      ]);
      setCredentials(credentialRows);
      setJobs(jobRows.slice(0, 30));
      setSelectedCredentialId((current) => current || String(credentialRows.find((credential) => credential.active)?.id ?? credentialRows[0]?.id ?? ""));
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Errore caricamento Poste Online");
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  const hasActiveJobs = jobs.some((job) => job.status === "pending" || job.status === "queued_resume" || job.status === "processing");

  useEffect(() => {
    if (!hasActiveJobs) return undefined;
    const interval = window.setInterval(() => {
      void loadData();
    }, 10000);
    return () => window.clearInterval(interval);
  }, [hasActiveJobs]);

  const summary = summarizePostaOnlineWorkspace(credentials, jobs, form, selectedCredentialId);

  return {
    credentials,
    jobs,
    form,
    setForm,
    selectedCredentialId,
    setSelectedCredentialId,
    busy,
    setBusy,
    notice,
    setNotice,
    error,
    setError,
    loadData,
    hasActiveJobs,
    activeCredentials: summary.activeCredentials,
    warningCredentials: summary.warningCredentials,
    latestUsage: summary.latestUsage,
    latestRegisteredMailJob: summary.latestRegisteredMailJob,
    latestCredentialTest: summary.latestCredentialTest,
    canCreateCredential: summary.canCreateCredential,
    selectedCredential: summary.selectedCredential,
  };
}

async function runPostaOnlineAction(
  state: PostaOnlineWorkspaceState,
  busyKey: string,
  errorFallback: string,
  action: () => Promise<void>,
): Promise<void> {
  state.setBusy(busyKey);
  try {
    await action();
    await state.loadData();
  } catch (actionError) {
    state.setError(actionError instanceof Error ? actionError.message : errorFallback);
  } finally {
    state.setBusy(null);
  }
}

export function createPostaOnlineActions(state: PostaOnlineWorkspaceState) {
  async function handleCreateCredential(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = getStoredAccessToken();
    if (!token || !state.canCreateCredential) return;
    await runPostaOnlineAction(state, "create-credential", "Errore salvataggio credenziale Poste Online", async () => {
      state.setNotice(null);
      await createPostaOnlineCredential(token, {
        label: state.form.label.trim(),
        username: state.form.username.trim(),
        password: state.form.password,
        min_delay_ms: Number(state.form.minDelayMs),
        max_delay_ms: Number(state.form.maxDelayMs),
      });
      state.setForm(createDefaultForm());
      state.setNotice("Credenziale Poste Online salvata.");
    });
  }

  async function handleToggleCredential(credential: PostaOnlineCredential): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    await runPostaOnlineAction(state, `toggle-${credential.id}`, "Errore aggiornamento credenziale Poste Online", async () => {
      await updatePostaOnlineCredential(token, credential.id, { active: !credential.active });
    });
  }

  async function handleDeleteCredential(credentialId: number): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    await runPostaOnlineAction(state, `delete-${credentialId}`, "Errore eliminazione credenziale Poste Online", async () => {
      await deletePostaOnlineCredential(token, credentialId);
    });
  }

  async function handleTestCredential(credential: PostaOnlineCredential): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    await runPostaOnlineAction(state, `test-${credential.id}`, "Errore accodamento test Poste Online", async () => {
      state.setNotice(null);
      await testPostaOnlineCredential(token, credential.id, {
        min_delay_ms: credential.min_delay_ms,
        max_delay_ms: credential.max_delay_ms,
      });
      state.setNotice("Test login Poste Online accodato sul worker.");
    });
  }

  async function handleCreateRegisteredMailJob(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    await runPostaOnlineAction(state, "create-job", "Errore accodamento import Poste Online", async () => {
      state.setNotice(null);
      await createPostaOnlineRegisteredMailJob(token, {
        credential_id: state.selectedCredentialId ? Number(state.selectedCredentialId) : null,
        annualita: [2022, 2023],
        include_contacts: true,
        include_details: true,
        max_pages: null,
        max_details: null,
        continue_on_error: true,
      });
      state.setNotice("Import raccomandate 2022-2023 accodato sul worker.");
    });
  }

  async function handleRerunJob(jobId: number): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    await runPostaOnlineAction(state, `rerun-${jobId}`, "Errore rilancio job Poste Online", async () => {
      await rerunPostaOnlineRegisteredMailJob(token, jobId);
    });
  }

  return {
    handleCreateCredential,
    handleToggleCredential,
    handleDeleteCredential,
    handleTestCredential,
    handleCreateRegisteredMailJob,
    handleRerunJob,
  };
}
