"use client";

import { FormEvent, useState } from "react";

import { InazCredentialPanel } from "@/components/presenze/inaz-credential-panel";
import styles from "@/components/presenze/inaz-credentials.module.css";
import { EmptyState } from "@/components/ui/empty-state";
import { LockIcon } from "@/components/ui/icons";
import { createStepCredential, deleteStepCredential, testStepCredential, updateStepCredential } from "@/lib/api";
import { formatDateTime } from "@/lib/presentation";
import type { StepCredential } from "@/types/step";

type StepCredentialsPanelProps = {
  token: string;
  credentials: StepCredential[];
  onChanged: (notice: string | null) => Promise<void>;
  onError: (message: string) => void;
};

type CredentialForm = { label: string; username: string; password: string };

const EMPTY_FORM: CredentialForm = { label: "STEP", username: "", password: "" };
const FORM_FIELDS = [
  { field: "label", label: "Etichetta", type: "text", autoComplete: "off" },
  { field: "username", label: "Utente STEP", type: "text", autoComplete: "off" },
  { field: "password", label: "Password STEP", type: "password", autoComplete: "new-password" },
] as const;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function CredentialCard({
  credential,
  busy,
  onAction,
}: {
  credential: StepCredential;
  busy: string | null;
  onAction: (action: "test" | "toggle" | "delete", credential: StepCredential) => void;
}) {
  return (
    <li className={styles.record}>
      <div className={styles.account}>
        <div>
          <h4 className={styles.identity}>{credential.label}</h4>
          <p className={styles.detail}>{credential.username}</p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${credential.active ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-gray-100 text-gray-600"}`}
        >
          {credential.active ? "Attiva" : "Disattiva"}
        </span>
      </div>
      {credential.last_error ? <p className="mt-2 text-sm text-red-700">{credential.last_error}</p> : null}
      <dl className={styles.meta}>
        <div><dt className={styles.caption}>Ultimo utilizzo</dt><dd>{formatDateTime(credential.last_used_at)}</dd></div>
        <div><dt className={styles.caption}>Errori consecutivi</dt><dd>{credential.consecutive_failures}</dd></div>
      </dl>
      <div className={styles.actions}>
        <button className="btn-secondary" disabled={busy !== null} onClick={() => onAction("test", credential)} type="button">
          Test login
        </button>
        <button className="btn-secondary" disabled={busy !== null} onClick={() => onAction("toggle", credential)} type="button">
          {credential.active ? "Disattiva" : "Attiva"}
        </button>
        <button className={styles.danger} disabled={busy !== null} onClick={() => onAction("delete", credential)} type="button">
          Elimina
        </button>
      </div>
    </li>
  );
}

function StepCredentialFields({ form, onChange }: { form: CredentialForm; onChange: (form: CredentialForm) => void }) {
  return (
    <div className={styles.fields}>
      {FORM_FIELDS.map(({ field, label, type, autoComplete }) => (
        <label key={field} className="block text-sm font-medium text-gray-700">
          {label}
          <input
            autoComplete={autoComplete}
            className="form-control mt-1"
            name={field}
            onChange={function updateField(event) {
              onChange({ ...form, [field]: event.target.value });
            }}
            required
            type={type}
            value={form[field]}
          />
        </label>
      ))}
    </div>
  );
}

const ACTION_NOTICES = {
  test: "Test login STEP accodato sul worker.",
  toggle: null,
  delete: null,
} as const;

export function StepCredentialsPanel({ token, credentials, onChanged, onError }: StepCredentialsPanelProps) {
  const [form, setForm] = useState<CredentialForm>(EMPTY_FORM);
  const [busy, setBusy] = useState<string | null>(null);
  const canSave = Boolean(form.label.trim() && form.username.trim() && form.password);

  async function run(key: string, operation: () => Promise<unknown>, notice: string | null): Promise<void> {
    setBusy(key);
    try {
      await operation();
      await onChanged(notice);
    } catch (error) {
      onError(errorMessage(error, "Operazione credenziale STEP non riuscita"));
    } finally {
      setBusy(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canSave) return;
    await run(
      "create",
      async () => {
        await createStepCredential(token, { label: form.label.trim(), username: form.username.trim(), password: form.password });
        setForm(EMPTY_FORM);
      },
      "Credenziale STEP salvata.",
    );
  }

  function handleAction(action: "test" | "toggle" | "delete", credential: StepCredential): void {
    const operations = {
      test: () => testStepCredential(token, credential.id),
      toggle: () => updateStepCredential(token, credential.id, { active: !credential.active }),
      delete: () => deleteStepCredential(token, credential.id),
    };
    void run(`${action}-${credential.id}`, operations[action], ACTION_NOTICES[action]);
  }

  return (
    <InazCredentialPanel titleId="step-credentials-title" title="Accesso portale STEP" icon={LockIcon}
      description="Il worker STEP usa questi account per le sincronizzazioni. GAIA cifra le password e disattiva la credenziale dopo 3 accessi rifiutati.">
      {credentials.length === 0 ? (
        <EmptyState icon={LockIcon} title="Nessuna credenziale STEP" description="Aggiungi il primo account da usare nelle sincronizzazioni." />
      ) : (
        <ul className="grid gap-3" aria-label="Credenziali STEP salvate">
          {credentials.map((credential) => (
            <CredentialCard key={credential.id} busy={busy} credential={credential} onAction={handleAction} />
          ))}
        </ul>
      )}
      <details className={styles.editor}>
        <summary>Nuova credenziale STEP</summary>
        <form onSubmit={(event) => void handleSubmit(event)}>
          <StepCredentialFields form={form} onChange={setForm} />
          <div className="flex flex-wrap gap-3">
            <button className="btn-primary" disabled={!canSave || busy !== null} type="submit">
              {busy === "create" ? "Salvataggio..." : "Salva credenziale"}
            </button>
          </div>
        </form>
      </details>
    </InazCredentialPanel>
  );
}
