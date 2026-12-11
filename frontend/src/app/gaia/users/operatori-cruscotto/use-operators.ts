import { useEffect, useMemo, useState } from "react";

import {
  buildOperatorRows, createLinkResolver, currentMonth, hasPresenzeAnomaly,
  type ModuleAccess, type Operator, type OperatorBundle, type OperatorCatalogs, type OperatorLinks,
} from "./operator-model";
import { errorMessage } from "../use-users-directory";
import { getOperatorDetail, getOperators } from "@/features/operazioni/api/client";
import {
  getCurrentUser, getNetworkDevices, getPresenzeCollaboratorSummary, listAllApplicationUsers, listAllPresenzeCollaborators, listPresenzeDailyRecords,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { CurrentUser } from "@/types/api";

const PAGE_SIZE = 100;

type Page<T> = { items?: T[]; total?: number };
type DirectoryState = { catalogs: OperatorCatalogs; access: ModuleAccess; loading: boolean; error: string | null };
export type LinkResolver = (gaiaUserId: number | null) => OperatorLinks;

const initialState: DirectoryState = {
  catalogs: { operators: [], users: [], collaborators: [], devices: [] },
  access: { accessi: false, presenze: false, rete: false },
  loading: true,
  error: null,
};

async function loadAllPages<T>(loadPage: (page: number) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const { items: batch = [], total } = await loadPage(page);
    items.push(...batch);
    if (batch.length === 0 || items.length >= (total ?? items.length)) return items;
  }
}

function moduleAccess({ role, enabled_modules: modules }: CurrentUser): ModuleAccess {
  const isAdmin = role === "admin" || role === "super_admin";
  return { accessi: isAdmin || modules.includes("accessi"), presenze: isAdmin || modules.includes("presenze"), rete: isAdmin || modules.includes("rete") };
}

async function loadCatalogs(token: string, access: ModuleAccess): Promise<OperatorCatalogs> {
  const [operators, users, collaborators, devices] = await Promise.all([
    loadAllPages<Operator>((page) => getOperators({ page: String(page), page_size: String(PAGE_SIZE) }) as Promise<Page<Operator>>),
    access.accessi ? listAllApplicationUsers(token) : [],
    access.presenze ? listAllPresenzeCollaborators(token) : [],
    access.rete ? loadAllPages((page) => getNetworkDevices(token, { page, pageSize: PAGE_SIZE })) : [],
  ]);
  return { operators, users, collaborators, devices };
}

export function useOperatorsDirectory() {
  const [state, setState] = useState(initialState);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const token = getStoredAccessToken();
      if (!token) throw new Error("Sessione scaduta: accedi di nuovo.");
      const access = moduleAccess(await getCurrentUser(token));
      if (cancelled) return;
      const catalogs = await loadCatalogs(token, access);
      if (!cancelled) setState({ catalogs, access, loading: false, error: null });
    }
    load().catch((error: unknown) => {
      if (!cancelled) setState({ ...initialState, loading: false, error: errorMessage(error, "Errore caricamento cruscotto operatori") });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const { catalogs, access } = state;
  const rows = useMemo(() => buildOperatorRows(catalogs, access), [catalogs, access]);
  const resolveLinks = useMemo(() => createLinkResolver(catalogs), [catalogs]);
  return { ...state, rows, resolveLinks };
}

async function loadPresenze(collaboratorId: string): Promise<Pick<OperatorBundle, "presenzeSummary" | "presenzeAnomalies">> {
  const token = getStoredAccessToken() as string;
  const { start, end } = currentMonth();
  const [summary, records] = await Promise.all([
    getPresenzeCollaboratorSummary(token, collaboratorId, start, end),
    loadAllPages((page) => listPresenzeDailyRecords(token, { collaboratorId, dateFrom: start, dateTo: end, page, pageSize: PAGE_SIZE })),
  ]);
  return { presenzeSummary: summary.items, presenzeAnomalies: records.filter(hasPresenzeAnomaly).length };
}

async function loadBundle(operatorId: string, resolveLinks: LinkResolver): Promise<OperatorBundle> {
  const detail = await getOperatorDetail(operatorId);
  const links = resolveLinks(detail.operator.gaia_user_id);
  const presenze = links.collaborator ? await loadPresenze(links.collaborator.id) : { presenzeSummary: [], presenzeAnomalies: 0 };
  return { detail, ...links, ...presenze };
}

/** Dettaglio di un operatore; il chiamante rimonta la scheda a ogni cambio di operatore. */
export function useOperatorBundle(operatorId: string, resolveLinks: LinkResolver) {
  const [state, setState] = useState<{ bundle: OperatorBundle | null; error: string | null }>({ bundle: null, error: null });

  useEffect(() => {
    let cancelled = false;
    loadBundle(operatorId, resolveLinks)
      .then((bundle) => ({ bundle, error: null }))
      .catch((error: unknown) => ({ bundle: null, error: errorMessage(error, "Errore caricamento dettaglio operatore") }))
      .then((next) => {
        if (!cancelled) setState(next);
      });
    return () => {
      cancelled = true;
    };
  }, [operatorId, resolveLinks]);

  return state;
}
