"use client";

import { useEffect, useState } from "react";

import { RiordinoModulePage } from "@/components/riordino/module-page";
import { formatRiordinoDate, formatRiordinoLabel } from "@/components/riordino/shared/format";
import {
  createRiordinoDocumentType,
  createRiordinoIssueType,
  deleteRiordinoDocumentType,
  deleteRiordinoIssueType,
  listRiordinoDocumentTypes,
  listRiordinoIssueTypes,
  listRiordinoMunicipalities,
  updateRiordinoDocumentType,
  updateRiordinoIssueType,
} from "@/lib/riordino-api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { RiordinoDocumentTypeConfig, RiordinoIssueTypeConfig } from "@/types/riordino";

import { ConfigTypeFormFields, ConfigTypeRow } from "./config-type-parts";

const ISSUE_CATEGORIES = ["administrative", "technical", "cadastral", "documentary", "gis"];
const ISSUE_SEVERITIES = ["low", "medium", "high", "blocking"];
const EMPTY_DOCUMENT_FORM = { code: "", label: "", description: "", sort_order: 0, is_active: true };
const EMPTY_ISSUE_FORM = {
  code: "",
  label: "",
  category: "documentary",
  default_severity: "medium",
  description: "",
  sort_order: 0,
  is_active: true,
};

function fetchConfiguration(token: string) {
  return Promise.all([listRiordinoDocumentTypes(token), listRiordinoIssueTypes(token), listRiordinoMunicipalities(token)]);
}

export default function RiordinoConfigPage() {
  const [token, setToken] = useState<string | null>(null);
  const [documentTypes, setDocumentTypes] = useState<RiordinoDocumentTypeConfig[]>([]);
  const [issueTypes, setIssueTypes] = useState<RiordinoIssueTypeConfig[]>([]);
  const [municipalities, setMunicipalities] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [documentForm, setDocumentForm] = useState(EMPTY_DOCUMENT_FORM);
  const [issueForm, setIssueForm] = useState(EMPTY_ISSUE_FORM);

  useEffect(() => {
    setToken(getStoredAccessToken());
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }
    const currentToken = token;

    async function loadData() {
      try {
        const [documentTypeItems, issueTypeItems, municipalityItems] = await fetchConfiguration(currentToken);
        setDocumentTypes(documentTypeItems);
        setIssueTypes(issueTypeItems);
        setMunicipalities(municipalityItems);
        setError(null);
      } catch (currentError) {
        setError(errorMessageOr(currentError, "Impossibile caricare la configurazione"));
      }
    }

    void loadData();
  }, [token]);

  async function runMutation(mutate: (currentToken: string) => Promise<unknown>, fallbackMessage: string) {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await mutate(token);
      const [documentTypeItems, issueTypeItems, municipalityItems] = await fetchConfiguration(token);
      setDocumentTypes(documentTypeItems);
      setIssueTypes(issueTypeItems);
      setMunicipalities(municipalityItems);
    } catch (currentError) {
      setError(errorMessageOr(currentError, fallbackMessage));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateDocumentType() {
    await runMutation(async (currentToken) => {
      await createRiordinoDocumentType(currentToken, { ...documentForm, description: documentForm.description || null });
      setDocumentForm(EMPTY_DOCUMENT_FORM);
    }, "Impossibile creare la tipologia documento");
  }

  async function handleToggleDocumentType(item: RiordinoDocumentTypeConfig) {
    await runMutation(
      (currentToken) => updateRiordinoDocumentType(currentToken, item.id, { is_active: !item.is_active }),
      "Impossibile aggiornare la tipologia documento",
    );
  }

  async function handleDeleteDocumentType(id: string) {
    await runMutation((currentToken) => deleteRiordinoDocumentType(currentToken, id), "Impossibile eliminare la tipologia documento");
  }

  async function handleCreateIssueType() {
    await runMutation(async (currentToken) => {
      await createRiordinoIssueType(currentToken, { ...issueForm, description: issueForm.description || null });
      setIssueForm(EMPTY_ISSUE_FORM);
    }, "Impossibile creare la tipologia issue");
  }

  async function handleToggleIssueType(item: RiordinoIssueTypeConfig) {
    await runMutation(
      (currentToken) => updateRiordinoIssueType(currentToken, item.id, { is_active: !item.is_active }),
      "Impossibile aggiornare la tipologia issue",
    );
  }

  async function handleDeleteIssueType(id: string) {
    await runMutation((currentToken) => deleteRiordinoIssueType(currentToken, id), "Impossibile eliminare la tipologia issue");
  }

  return (
    <RiordinoModulePage
      title="Configurazione Riordino"
      description="Gestione tipologie documento, tipologie issue e comuni gia presenti nel dominio Riordino."
      breadcrumb="Riordino"
      requiredSection="riordino.config"
      requiredRoles={["admin", "super_admin"]}
    >
      {error ? (
        <article className="panel-card border border-red-100 bg-red-50/60">
          <p className="text-sm font-medium text-red-700">Errore configurazione</p>
          <p className="mt-1 text-sm text-red-600">{error}</p>
        </article>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <article className="panel-card">
          <p className="section-title">Tipologie documento</p>
          <ConfigTypeFormFields form={documentForm} setForm={setDocumentForm} busy={busy} createLabel="Crea tipologia documento" onCreate={() => void handleCreateDocumentType()} />
          <div className="mt-4 space-y-3">
            {documentTypes.map((item) => (
              <ConfigTypeRow key={item.id} item={item} busy={busy} onToggle={() => void handleToggleDocumentType(item)} onDelete={() => void handleDeleteDocumentType(item.id)}>
                <p className="mt-1 text-sm text-gray-500">{item.description || "Nessuna descrizione"} • ordine {item.sort_order}</p>
                <p className="mt-1 text-xs text-gray-400">Aggiornata il {formatRiordinoDate(item.updated_at, true)}</p>
              </ConfigTypeRow>
            ))}
          </div>
        </article>

        <article className="panel-card">
          <p className="section-title">Tipologie issue</p>
          <ConfigTypeFormFields form={issueForm} setForm={setIssueForm} busy={busy} createLabel="Crea tipologia issue" onCreate={() => void handleCreateIssueType()}>
            <select className="form-control" value={issueForm.category} onChange={(event) => setIssueForm((current) => ({ ...current, category: event.target.value }))}>
              {ISSUE_CATEGORIES.map((item) => (
                <option key={item} value={item}>{formatRiordinoLabel(item)}</option>
              ))}
            </select>
            <select className="form-control" value={issueForm.default_severity} onChange={(event) => setIssueForm((current) => ({ ...current, default_severity: event.target.value }))}>
              {ISSUE_SEVERITIES.map((item) => (
                <option key={item} value={item}>{formatRiordinoLabel(item)}</option>
              ))}
            </select>
          </ConfigTypeFormFields>
          <div className="mt-4 space-y-3">
            {issueTypes.map((item) => (
              <ConfigTypeRow key={item.id} item={item} busy={busy} onToggle={() => void handleToggleIssueType(item)} onDelete={() => void handleDeleteIssueType(item.id)}>
                <p className="mt-1 text-sm text-gray-500">
                  {formatRiordinoLabel(item.category)} • severita default {formatRiordinoLabel(item.default_severity)} • ordine {item.sort_order}
                </p>
                <p className="mt-1 text-sm text-gray-500">{item.description || "Nessuna descrizione"}</p>
              </ConfigTypeRow>
            ))}
          </div>
        </article>
      </div>

      <article className="panel-card">
        <p className="section-title">Comuni rilevati</p>
        <p className="section-copy mt-1">L&apos;elenco deriva dalle pratiche presenti nel dominio.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {municipalities.length === 0 ? (
            <p className="text-sm text-gray-500">Nessun comune disponibile.</p>
          ) : (
            municipalities.map((item) => (
              <span key={item} className="rounded-full bg-[#EAF3E8] px-3 py-1 text-sm text-[#1D4E35]">
                {item}
              </span>
            ))
          )}
        </div>
      </article>
    </RiordinoModulePage>
  );
}
