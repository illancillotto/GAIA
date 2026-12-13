import { useEffect, useState } from "react";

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

export function useRiordinoConfigData() {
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

  return {
    documentTypes,
    issueTypes,
    municipalities,
    busy,
    error,
    documentForm,
    setDocumentForm,
    issueForm,
    setIssueForm,
    runMutation,
  };
}

export type RiordinoConfigData = ReturnType<typeof useRiordinoConfigData>;

export function createRiordinoConfigActions(config: RiordinoConfigData) {
  async function handleCreateDocumentType() {
    await config.runMutation(async (currentToken) => {
      await createRiordinoDocumentType(currentToken, { ...config.documentForm, description: config.documentForm.description || null });
      config.setDocumentForm(EMPTY_DOCUMENT_FORM);
    }, "Impossibile creare la tipologia documento");
  }

  async function handleToggleDocumentType(item: RiordinoDocumentTypeConfig) {
    await config.runMutation(
      (currentToken) => updateRiordinoDocumentType(currentToken, item.id, { is_active: !item.is_active }),
      "Impossibile aggiornare la tipologia documento",
    );
  }

  async function handleDeleteDocumentType(id: string) {
    await config.runMutation((currentToken) => deleteRiordinoDocumentType(currentToken, id), "Impossibile eliminare la tipologia documento");
  }

  async function handleCreateIssueType() {
    await config.runMutation(async (currentToken) => {
      await createRiordinoIssueType(currentToken, { ...config.issueForm, description: config.issueForm.description || null });
      config.setIssueForm(EMPTY_ISSUE_FORM);
    }, "Impossibile creare la tipologia issue");
  }

  async function handleToggleIssueType(item: RiordinoIssueTypeConfig) {
    await config.runMutation(
      (currentToken) => updateRiordinoIssueType(currentToken, item.id, { is_active: !item.is_active }),
      "Impossibile aggiornare la tipologia issue",
    );
  }

  async function handleDeleteIssueType(id: string) {
    await config.runMutation((currentToken) => deleteRiordinoIssueType(currentToken, id), "Impossibile eliminare la tipologia issue");
  }

  return {
    handleCreateDocumentType,
    handleToggleDocumentType,
    handleDeleteDocumentType,
    handleCreateIssueType,
    handleToggleIssueType,
    handleDeleteIssueType,
  };
}

export type RiordinoConfigActions = ReturnType<typeof createRiordinoConfigActions>;
