"use client";

import { useState, type FormEvent } from "react";
import { ApiError, request } from "@/lib/api/core";
import { CredentialNotice } from "./inaz-credential-panel";
import styles from "./inaz-credentials.module.css";

type EditorProps = {
  account: string | null;
  busy: boolean;
  update: (form?: HTMLFormElement) => Promise<boolean>;
};

const testErrors: Record<number, string> = {
  404: "La credenziale HR non è più configurata. Ricarica la pagina.",
  409: "INAZ richiede una verifica interattiva. Controlla l’accesso dal portale.",
  428: "INAZ richiede il cambio password. Cambiala nel portale INAZ, poi aggiorna la credenziale con Modifica.",
  422: "Accesso a INAZ non confermato. Controlla la credenziale HR.",
};

function loginError(error: unknown) {
  if (error instanceof ApiError && error.status) return testErrors[error.status] ?? "Test non disponibile. Riprova tra poco.";
  return "Impossibile completare il test. Controlla la connessione e riprova.";
}

export function HrAccountActions({ account, busy, update, token }: EditorProps & { token: string }) {
  const [editing, setEditing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState({ failed: false, text: "" });

  async function testAccess() {
    setTesting(true);
    setResult({ failed: false, text: "Verifica dell’accesso a INAZ in corso…" });
    try {
      await request<void>("/presenze/inaz-hr/credential/test", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      setResult({ failed: false, text: "Accesso a INAZ verificato." });
    } catch (error) {
      setResult({ failed: true, text: loginError(error) });
    } finally {
      setTesting(false);
    }
  }

  function edit() {
    setResult({ failed: false, text: "" });
    setEditing(true);
  }

  if (!account || editing) {
    return <HrEditor account={account} busy={busy} update={update} close={() => setEditing(false)} />;
  }
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={busy || testing} onClick={edit}>Modifica</button>
        <button type="button" className="btn-secondary" disabled={busy || testing} onClick={testAccess}>{testing ? "Test in corso…" : "Test"}</button>
      </div>
      <CredentialNotice failed={result.failed}>{result.text}</CredentialNotice>
    </>
  );
}

function HrEditor({ account, busy, update, close }: EditorProps & { close: () => void }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await update(event.currentTarget)) close();
  }
  return (
    <form className="grid gap-4" onSubmit={submit}>
      <div className={styles.fields}>
        <label className="text-sm font-medium">Utente INAZ<input className="form-control mt-1" name="username" required maxLength={256} defaultValue={account ?? ""} autoFocus={Boolean(account)} autoComplete="off" /></label>
        <label className="text-sm font-medium">Password INAZ<input className="form-control mt-1" name="password" type="password" required maxLength={4096} autoComplete="new-password" /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={busy} type="submit">Salva credenziale HR</button>
        {account && <>
          <button type="button" className="btn-secondary" disabled={busy} onClick={close}>Annulla</button>
          <button className={styles.danger} disabled={busy} type="button" onClick={() => void update()}>Rimuovi credenziale HR</button>
        </>}
      </div>
    </form>
  );
}
