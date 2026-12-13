"use client";

import { type FormEvent, useState } from "react";

import { InazCredentialPanel } from "@/components/presenze/inaz-credential-panel";
import styles from "@/components/presenze/inaz-credentials.module.css";
import { EmptyState } from "@/components/ui/empty-state";
import { LockIcon } from "@/components/ui/icons";
import { createStepCredential, deleteStepCredential, testStepCredential, updateStepCredential } from "@/lib/api";
import { formatDateTime } from "@/lib/presentation";
import type { StepCredential } from "@/types/step";

type CredentialActions = {
  edit: (credential: StepCredential) => void;
  run: (action: "test" | "toggle" | "delete", credential: StepCredential) => void;
};

type StepCredentialsPanelProps = {
  token: string;
  credentials: StepCredential[];
  onChanged: (notice: string | null) => Promise<void>;
  onError: (message: string) => void;
};

type CredentialForm = { id: number | null; label: string; username: string; password: string };

const EMPTY_FORM: CredentialForm = { id: null, label: "STEP", username: "", password: "" };
const FORM_FIELDS = [
  { field: "label", label: "Etichetta", type: "text", autoComplete: "off" },
  { field: "username", label: "Utente STEP", type: "text", autoComplete: "off" },
  { field: "password", label: "Password STEP", type: "password", autoComplete: "new-password" },
] as const;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function CredentialCard({ credential, busy, actions }: {
  credential: StepCredential;
  busy: string | null;
  actions: CredentialActions;
}) {
  return (
    <li className={styles.record}>
      <div className={styles.account}>
        <div>
          <h4 className={styles.identity}>{credential.label}</h4>
          <p className={styles.detail}>{credential.username}</p>
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${credential.active ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-gray-100 text-gray-600"}`}>
          {credential.active ? "Attiva" : "Disattiva"}
        </span>
      </div>
      {credential.last_error ? <p className="mt-2 text-sm text-red-700">{credential.last_error}</p> : null}
      <dl className={styles.meta}>
        <div><dt className={styles.caption}>Ultimo utilizzo</dt><dd>{formatDateTime(credential.last_used_at)}</dd></div>
        <div><dt className={styles.caption}>Errori consecutivi</dt><dd>{credential.consecutive_failures}</dd></div>
      </dl>
      <div className={styles.actions}>
        <button className="btn-secondary" disabled={busy !== null} onClick={function edit() { actions.edit(credential); }} type="button">Modifica</button>
        <button className="btn-secondary" disabled={busy !== null} onClick={() => actions.run("test", credential)} type="button">
          Test login
        </button>
        <button className="btn-secondary" disabled={busy !== null} onClick={() => actions.run("toggle", credential)} type="button">
          {credential.active ? "Disattiva" : "Attiva"}
        </button>
        <button className={styles.danger} disabled={busy !== null} onClick={() => actions.run("delete", credential)} type="button">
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
            required={field !== "password"}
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

function saveCredential(token: string, form: CredentialForm): Promise<StepCredential> {
  const { id, password } = form;
  const fields = { label: form.label.trim(), username: form.username.trim() };
  if (id === null) return createStepCredential(token, { ...fields, password });
  return updateStepCredential(token, id, { ...fields, password: password || undefined });
}

function useStepCredentialEditor() {
  const [form, setForm] = useState<CredentialForm>(EMPTY_FORM);
  const [open, setOpen] = useState(false);

  function reset() {
    setForm(EMPTY_FORM);
    setOpen(false);
  }

  function edit({ id, label, username }: StepCredential) {
    setForm({ id, label, username, password: "" });
    setOpen(true);
  }

  const canSave = Boolean(form.label.trim() && form.username.trim() && (form.id !== null || form.password));
  return { form, setForm, open, setOpen, reset, edit, canSave };
}

function StepCredentialEditor({ editor, busy, onSubmit }: {
  editor: ReturnType<typeof useStepCredentialEditor>;
  busy: string | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}) {
  const { form, setForm, open, setOpen, reset, canSave } = editor;
  const editing = form.id !== null;
  return (
    <details className={styles.editor} open={open} onToggle={function syncDisclosure(event) { setOpen(event.currentTarget.open); }}>
      <summary>{editing ? `Modifica credenziale #${form.id}` : "Nuova credenziale STEP"}</summary>
      <form onSubmit={function submit(event) { void onSubmit(event); }}>
        <StepCredentialFields form={form} onChange={setForm} />
        {editing && <p className={styles.detail}>Lascia vuota la password per mantenere quella salvata.</p>}
        <div className="flex flex-wrap gap-3">
          <button className="btn-primary" disabled={!canSave || busy !== null} type="submit">
            {busy === "save" ? "Salvataggio..." : editing ? "Aggiorna credenziale" : "Salva credenziale"}
          </button>
          {editing && <button className="btn-secondary" disabled={busy !== null} onClick={reset} type="button">Annulla modifica</button>}
        </div>
      </form>
    </details>
  );
}

export function StepCredentialsPanel({ token, credentials, onChanged, onError }: StepCredentialsPanelProps) {
  const editor = useStepCredentialEditor();
  const [busy, setBusy] = useState<string | null>(null);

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
    if (!editor.canSave) return;
    await run(
      "save",
      async () => {
        await saveCredential(token, editor.form);
        editor.reset();
      },
      "Credenziale STEP salvata.",
    );
  }

  async function removeCredential(id: number) {
    await deleteStepCredential(token, id);
    if (editor.form.id === id) editor.reset();
  }

  function handleAction(action: "test" | "toggle" | "delete", credential: StepCredential): void {
    const operations = {
      test: () => testStepCredential(token, credential.id),
      toggle: () => updateStepCredential(token, credential.id, { active: !credential.active }),
      delete: () => removeCredential(credential.id),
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
            <CredentialCard key={credential.id} busy={busy} credential={credential} actions={{ edit: editor.edit, run: handleAction }} />
          ))}
        </ul>
      )}
      <StepCredentialEditor editor={editor} busy={busy} onSubmit={handleSubmit} />
    </InazCredentialPanel>
  );
}
