"use client";

import { useEffect, useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { LockIcon, UsersIcon } from "@/components/ui/icons";
import {
  createPresenzeCredential,
  deletePresenzeCredential,
  listPresenzeCredentials,
  testPresenzeCredential,
  updatePresenzeCredential,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { formatDateTime } from "@/lib/presentation";
import type { PresenzeCredential } from "@/types/api";

import { PresenzeCredentialForm, useCredentialEditor, type CredentialForm } from "./presenze-credential-editor";
import { CredentialNotice, InazCredentialPanel } from "./inaz-credential-panel";
import styles from "./inaz-credentials.module.css";

type VaultFeedback = {
  error: string | null;
  success: string | null;
};

function credentialStatusTone(credential: PresenzeCredential): string {
  if (!credential.active) return "border-slate-200 bg-slate-100 text-slate-600";
  if (credential.last_error) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-emerald-200 bg-emerald-50 text-emerald-700";
}

function credentialStatusLabel(credential: PresenzeCredential): string {
  if (!credential.active) return "Disattiva";
  if (credential.last_error) return "Da verificare";
  return "Attiva";
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function loadCredentialList(
  setCredentials: (credentials: PresenzeCredential[]) => void,
  setFeedback: (feedback: VaultFeedback) => void,
  setLoading: (loading: boolean) => void,
) {
  const token = getStoredAccessToken();
  if (!token) return;
  try {
    setCredentials(await listPresenzeCredentials(token));
  } catch (loadError) {
    setFeedback({ error: errorMessage(loadError, "Errore caricamento credenziali portale"), success: null });
  } finally {
    setLoading(false);
  }
}

async function submitCredentialForm(
  form: CredentialForm,
  resetForm: () => void,
  setFeedback: (feedback: VaultFeedback) => void,
  reload: () => Promise<void>,
) {
  const token = getStoredAccessToken();
  if (!token) return;
  if (form.id == null) {
    await createPresenzeCredential(token, {
      label: form.label,
      username: form.username,
      password: form.password,
      active: form.active,
    });
    setFeedback({ error: null, success: "Credenziale portale creata." });
  } else {
    await updatePresenzeCredential(token, form.id, {
      label: form.label,
      username: form.username,
      password: form.password || undefined,
      active: form.active,
    });
    setFeedback({ error: null, success: "Credenziale portale aggiornata." });
  }
  resetForm();
  await reload();
}

async function removeCredential(
  credentialId: number,
  form: CredentialForm,
  resetForm: () => void,
  setFeedback: (feedback: VaultFeedback) => void,
  reload: () => Promise<void>,
) {
  const token = getStoredAccessToken();
  if (!token) return;
  await deletePresenzeCredential(token, credentialId);
  setFeedback({ error: null, success: "Credenziale portale eliminata." });
  if (form.id === credentialId) resetForm();
  await reload();
}

async function verifyCredential(
  credentialId: number,
  setFeedback: (feedback: VaultFeedback) => void,
  reload: () => Promise<void>,
) {
  const token = getStoredAccessToken();
  if (!token) return;
  const result = await testPresenzeCredential(token, credentialId);
  const url = result.authenticated_url ? `: ${result.authenticated_url}` : "";
  setFeedback({ error: null, success: `Login portale verificato${url}.` });
  await reload();
}

function VaultStatus({ error, success, loading, onReload }: VaultFeedback & { loading: boolean; onReload: () => void }) {
  if (loading) return <p role="status" className={styles.detail}>Caricamento credenziali...</p>;
  if (!error) return <CredentialNotice failed={false}>{success}</CredentialNotice>;
  return (
    <CredentialNotice failed>
      <strong>Problema nel vault personale</strong>
      <p>{error}</p>
      <button type="button" className="mt-1 underline" onClick={onReload}>Ricarica elenco</button>
    </CredentialNotice>
  );
}

function testActionLabel(testing: boolean, active: boolean): string {
  if (testing) return "Test...";
  if (active) return "Test";
  return "Test e riattiva";
}

function PresenzeCredentialRow({
  credential,
  testing,
  onEdit,
  onTest,
  onDelete,
}: {
  credential: PresenzeCredential;
  testing: boolean;
  onEdit: (credential: PresenzeCredential) => void;
  onTest: (credentialId: number) => void;
  onDelete: (credentialId: number) => void;
}) {
  return (
    <li className={styles.record}>
      <div className={styles.account}>
        <div>
          <h4 className={styles.identity}>{credential.label}</h4>
          <p className={styles.detail}>{credential.username}</p>
        </div>
        <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${credentialStatusTone(credential)}`}>
          {credentialStatusLabel(credential)}
        </span>
      </div>
      {!credential.active && <p className={styles.detail}>Per usare questo account nelle sincronizzazioni, riattivalo con un test di accesso o modifica lo stato.</p>}
      {credential.last_error && <p className="mt-2 text-sm text-red-700">{credential.last_error}</p>}
      <dl className={styles.meta}>
        <div><dt className={styles.caption}>Ultimo utilizzo</dt><dd>{formatDateTime(credential.last_used_at)}</dd></div>
        <div><dt className={styles.caption}>Ultimo URL di accesso</dt><dd>{credential.last_authenticated_url ?? "—"}</dd></div>
      </dl>
      <div className={styles.actions}>
        <button className="btn-secondary" type="button" onClick={() => onEdit(credential)}>
          Modifica
        </button>
        <button
          className={credential.active ? "btn-secondary" : "rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700 transition hover:bg-amber-100 disabled:opacity-60"}
          type="button"
          disabled={testing}
          onClick={() => onTest(credential.id)}
        >
          {testActionLabel(testing, credential.active)}
        </button>
        <button className={styles.danger} type="button" onClick={() => onDelete(credential.id)}>
          Elimina
        </button>
      </div>
    </li>
  );
}

function PresenzeCredentialList({
  credentials,
  testingId,
  onEdit,
  onTest,
  onDelete,
}: {
  credentials: PresenzeCredential[] | null;
  testingId: number | null;
  onEdit: (credential: PresenzeCredential) => void;
  onTest: (credentialId: number) => void;
  onDelete: (credentialId: number) => void;
}) {
  if (credentials === null) return null;
  if (credentials.length === 0) {
    return <EmptyState icon={LockIcon} title="Nessuna credenziale portale" description="Aggiungi il primo account da usare nei job di sync live." />;
  }
  return (
    <ul className="grid gap-3" aria-label="Credenziali personali salvate">
      {credentials.map((credential) => (
        <PresenzeCredentialRow
          key={credential.id}
          credential={credential}
          testing={testingId === credential.id}
          onEdit={onEdit}
          onTest={onTest}
          onDelete={onDelete}
        />
      ))}
    </ul>
  );
}

export function PresenzeCredentialVault() {
  const [credentials, setCredentials] = useState<PresenzeCredential[] | null>(null);
  const { form, setForm, editorRef, editCredential, resetForm } = useCredentialEditor();
  const [feedback, setFeedback] = useState<VaultFeedback>({ error: null, success: null });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);

  async function reload() {
    await loadCredentialList(setCredentials, setFeedback, setLoading);
  }

  function retryLoad() {
    setFeedback({ error: null, success: null });
    setLoading(true);
    void reload();
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleSubmit() {
    setSubmitting(true);
    setFeedback({ error: null, success: null });
    try {
      await submitCredentialForm(form, resetForm, setFeedback, reload);
    } catch (submitError) {
      setFeedback({ error: errorMessage(submitError, "Errore salvataggio credenziale portale"), success: null });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(credentialId: number) {
    setFeedback({ error: null, success: null });
    try {
      await removeCredential(credentialId, form, resetForm, setFeedback, reload);
    } catch (deleteError) {
      setFeedback({ error: errorMessage(deleteError, "Errore eliminazione credenziale portale"), success: null });
    }
  }

  async function handleTest(credentialId: number) {
    setTestingId(credentialId);
    setFeedback({ error: null, success: null });
    try {
      await verifyCredential(credentialId, setFeedback, reload);
    } catch (testError) {
      setFeedback({ error: errorMessage(testError, "Errore test credenziale portale"), success: null });
      await reload();
    } finally {
      setTestingId(null);
    }
  }

  return (
    <InazCredentialPanel titleId="inaz-vault-title" title="Vault personale" icon={UsersIcon}
      description="Le sincronizzazioni delle presenze usano gli account INAZ associati al tuo utente GAIA.">
      <VaultStatus {...feedback} loading={loading} onReload={retryLoad} />
      <PresenzeCredentialList
        credentials={credentials}
        testingId={testingId}
        onEdit={editCredential}
        onTest={handleTest}
        onDelete={handleDelete}
      />
      <PresenzeCredentialForm
        key={form.id}
        editorRef={editorRef}
        form={form}
        submitting={submitting}
        onChange={setForm}
        onSubmit={handleSubmit}
        onCancel={resetForm}
      />
    </InazCredentialPanel>
  );
}
