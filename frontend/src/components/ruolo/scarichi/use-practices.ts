"use client";

import { useState } from "react";

import type { DispatchOverview, ScarichiNotice } from "@/types/ruolo-scarichi";
import { byUrgency, practiceOf, type Practice } from "./practice";
import { useResource } from "./shared";

/** The last good answer: a refresh that fails never takes away the list, nor a PEC being written. */
function useKept<T>(data: T | null): T | null {
  const [kept, setKept] = useState<T | null>(data);
  if (data && data !== kept) setKept(data);
  return data ?? kept;
}

/** Every notice with where its sending stands; null until both lists have been read. */
export function usePractices(token: string, revision: number): { practices: Practice[] | null; messageSaved: boolean; error: string | null } {
  const notices = useResource<{ items: ScarichiNotice[] }>(token, "/notices", revision);
  const dispatch = useResource<DispatchOverview>(token, "/dispatch", revision);
  const list = useKept(notices.data);
  const sending = useKept(dispatch.data);
  const rows = new Map(sending?.items.map((row) => [row.notice_id, row]));
  return {
    practices: list && sending && list.items.map((notice) => practiceOf(notice, rows.get(notice.id))).sort(byUrgency),
    messageSaved: Boolean(sending?.message_saved),
    error: notices.error ?? dispatch.error,
  };
}
