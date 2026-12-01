import { useRef, useState, type RefObject } from "react";
import type { PresenzeCredential } from "@/types/api";
import styles from "./inaz-credentials.module.css";

export type CredentialForm = {
  id: number | null;
  label: string;
  username: string;
  password: string;
  active: boolean;
};

const DEFAULT_FORM: CredentialForm = {
  id: null,
  label: "",
  username: "",
  password: "",
  active: true,
};

export function useCredentialEditor() {
  const [form, setForm] = useState(DEFAULT_FORM);
  const editorRef = useRef<HTMLDetailsElement>(null);

  function resetForm() {
    setForm(DEFAULT_FORM);
    if (editorRef.current) editorRef.current.open = false;
  }

  function editCredential({ id, label, username, active }: PresenzeCredential) {
    setForm({ id, label, username, active, password: "" });
  }

  return { form, setForm, editorRef, resetForm, editCredential };
}

export function PresenzeCredentialForm({
  form,
  submitting,
  onChange,
  onSubmit,
  onCancel,
  editorRef,
}: {
  form: CredentialForm;
  submitting: boolean;
  onChange: (form: CredentialForm) => void;
  onSubmit: () => void;
  onCancel: () => void;
  editorRef: RefObject<HTMLDetailsElement>;
}) {
  const editing = form.id != null;
  return (
    <details className={styles.editor} ref={editorRef} open={editing}>
      <summary>{editing ? `Modifica credenziale #${form.id}` : "Nuova credenziale portale"}</summary>
      <form onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
        <div className={styles.fields}>
          <label className="block text-sm font-medium text-gray-700">
            Nome credenziale
            <input className="form-control mt-1" autoFocus={editing} required value={form.label} onChange={(event) => onChange({ ...form, label: event.target.value })} />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Utente portale
            <input className="form-control mt-1" required autoComplete="off" value={form.username} onChange={(event) => onChange({ ...form, username: event.target.value })} />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Password
            <input
              className="form-control mt-1"
              type="password"
              required={!editing}
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => onChange({ ...form, password: event.target.value })}
              placeholder={editing ? "Lascia vuoto per mantenere la password attuale" : ""}
            />
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-gray-700">
          <input checked={form.active} onChange={(event) => onChange({ ...form, active: event.target.checked })} type="checkbox" />
          Credenziale attiva
        </label>
        <div className="flex flex-wrap gap-3">
          <button className="btn-primary" type="submit" disabled={submitting}>
            {submitLabel(submitting, editing)}
          </button>
          {editing ? (
            <button className="btn-secondary" type="button" onClick={onCancel}>
              Annulla modifica
            </button>
          ) : null}
        </div>
      </form>
    </details>
  );
}

function submitLabel(submitting: boolean, editing: boolean): string {
  if (submitting) return "Salvataggio...";
  if (editing) return "Aggiorna credenziale";
  return "Crea credenziale";
}
