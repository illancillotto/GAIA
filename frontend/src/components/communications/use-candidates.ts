"use client";

import { useCallback, useEffect, useState } from "react";
import { initialNoticeSearch } from "@/lib/ruolo-notice-search";
import { communications } from "@/lib/communications-api";
import type { Account, Channel, Template } from "@/types/communications";
import { useCandidateResults } from "./use-candidate-results";

export function useCandidates(token: string, channel: Channel, canEdit: boolean) {
  const [filters, setFilters] = useState({ q: initialNoticeSearch(250), step_assigned: "false", only_postal_sent: "", prefer_interest: { pec: "true", email: "" }[channel], has_contact: "", state: "", date_from: "", date_to: "", account_id: "", batch_id: "", payment_state: { pec: "not_settled", email: "" }[channel], notification_state: "", has_pec: "", has_email: "", [`has_${channel}`]: "true" });
  const [revision, setRevision] = useState(0);
  const search = useDebouncedSearch(filters.q);
  const query = new URLSearchParams({ channel, year: "2021" });
  for (const [key, value] of Object.entries({ ...filters, q: search })) if (value) query.set(key, value);
  const list = useCandidateResults(token, query.toString());
  const catalogs = useCandidateCatalogs(token, canEdit, revision);
  const { refresh } = list;
  const reload = useCallback(() => { setRevision(value => value + 1); refresh(); }, [refresh]);
  return { filters, setFilters, reload, list,
    data: { ...list.data, ...catalogs.data },
    loading: list.loading === "list" || filters.q !== search,
    loadError: list.error || catalogs.error };
}

function useDebouncedSearch(value: string) {
  const [search, setSearch] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return search;
}

function useCandidateCatalogs(token: string, canEdit: boolean, revision: number) {
  const [data, setData] = useState<{ accounts: Account[]; templates: Template[] }>({ accounts: [], templates: [] });
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    Promise.all([
      canEdit ? communications<Account[]>(token, "/accounts", undefined, undefined, controller.signal) : Promise.resolve([]),
      communications<Template[]>(token, "/templates", undefined, undefined, controller.signal),
    ]).then(([accounts, templates]) => {
      if (!controller.signal.aborted) setData({ accounts, templates });
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [token, canEdit, revision]);
  return { data, error };
}
