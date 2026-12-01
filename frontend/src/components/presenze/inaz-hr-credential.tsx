"use client";

import { useEffect, useState } from "react";
import { request } from "@/lib/api/core";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

import { ShieldIcon } from "@/components/ui/icons";
import { CredentialNotice, InazCredentialPanel } from "./inaz-credential-panel";
import { HrAccountActions } from "./inaz-hr-account-actions";
import styles from "./inaz-credentials.module.css";

const endpoint = "/presenze/inaz-hr/credential";

export function InazHrCredential() {
  const { currentUser, token } = useSessionBootstrap();
  return currentUser?.role === "super_admin" && token ? <CredentialForm key={token} token={token} /> : null;
}

type HrConfiguration = { account: string | null; state: "busy" | "ready" | "failed"; text: string };

async function readConfiguration(token: string): Promise<HrConfiguration> {
  try {
    const { username } = await request<{ username: string | null }>(endpoint, { headers: { Authorization: `Bearer ${token}` } });
    return { account: username, state: "ready", text: username ? "" : "Credenziale da configurare." };
  } catch {
    return { account: null, state: "failed", text: "Lettura della configurazione non riuscita." };
  }
}

async function persistCredential(token: string, form?: HTMLFormElement) {
  const data = form && new FormData(form);
  const username = data ? String(data.get("username")).trim() : null;
  await request<void>(endpoint, {
    method: form ? "PUT" : "DELETE",
    headers: { Authorization: `Bearer ${token}` },
    body: data ? JSON.stringify({ username, password: data.get("password") }) : undefined,
  });
  return username;
}

function CredentialForm({ token }: { token: string }) {
  const [{ account, state, text }, setConfiguration] = useState<HrConfiguration>({ account: null, state: "busy", text: "Caricamento…" });

  useEffect(() => {
    let current = true;
    void readConfiguration(token).then((configuration) => {
      if (current) setConfiguration(configuration);
    });
    return () => { current = false; };
  }, [token]);

  async function update(form?: HTMLFormElement) {
    setConfiguration({ account, state: "busy", text: "Aggiornamento in corso…" });
    try {
      const username = await persistCredential(token, form);
      setConfiguration({ account: username, state: "ready", text: form ? "Credenziale salvata." : "Credenziale rimossa." });
      return true;
    } catch {
      setConfiguration({ account, state: "failed", text: "Modifica della credenziale non riuscita." });
      return false;
    }
  }

  return (
    <InazCredentialPanel titleId="inaz-hr-credential-title" title="Account amministratore HR" icon={ShieldIcon}
      description="Il worker Presenze usa questo account per le query HR su INAZ.">
      {account && <ConfiguredAccount account={account} />}
      <CredentialNotice failed={state === "failed"}>{text}</CredentialNotice>
      <HrAccountActions key={account} token={token} account={account} busy={state === "busy"} update={update} />
    </InazCredentialPanel>
  );
}

function ConfiguredAccount({ account }: { account: string }) {
  return (
    <div className={styles.account}>
      <div><p className={styles.caption}>Utente INAZ</p><p className={styles.identity}>{account}</p></div>
      <span className={styles.badge}>Configurato</span>
    </div>
  );
}
