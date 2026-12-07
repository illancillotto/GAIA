"use client";

import { useCallback, useEffect, useState } from "react";

import { CredentialNotice } from "@/components/presenze/inaz-credential-panel";
import { usePolling } from "@/hooks/use-polling";
import { listStepCredentials, listStepJobs } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { StepCredential, StepSyncJob } from "@/types/step";

import { StepCredentialsPanel } from "./step-credentials-panel";
import { ACTIVE_JOB_STATUSES, formatJobStatus, summarizeJob } from "./step-format";

function StepCredentialSettingsContent({ token }: { token: string }) {
  const [credentials, setCredentials] = useState<StepCredential[] | null>(null);
  const [lastTest, setLastTest] = useState<StepSyncJob | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [rows, jobs] = await Promise.all([listStepCredentials(token), listStepJobs(token)]);
      setCredentials(rows);
      setLastTest(jobs.find((job) => job.mode === "credential_test"));
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Errore caricamento credenziali STEP");
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);
  usePolling(load, { enabled: ACTIVE_JOB_STATUSES.has(lastTest?.status ?? ""), intervalMs: 5000 });

  async function handleChanged(message: string | null) {
    setNotice(message);
    await load();
  }

  return (
    <div className="space-y-4">
      {error ? <CredentialNotice failed>{error}</CredentialNotice> : null}
      {notice ? <CredentialNotice failed={false}>{notice}</CredentialNotice> : null}
      {lastTest ? (
        <CredentialNotice failed={lastTest.status === "failed"}>
          <strong>{`Test login STEP #${lastTest.id} · ${formatJobStatus(lastTest.status)}`}</strong>
          <p>{summarizeJob(lastTest)}</p>
        </CredentialNotice>
      ) : null}
      {credentials ? (
        <StepCredentialsPanel credentials={credentials} onChanged={handleChanged} onError={setError} token={token} />
      ) : null}
    </div>
  );
}

export function StepCredentialSettings() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    setToken(getStoredAccessToken());
  }, []);
  return token ? <StepCredentialSettingsContent key={token} token={token} /> : null;
}
