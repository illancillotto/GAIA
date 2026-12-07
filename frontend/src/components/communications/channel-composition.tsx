"use client";

import { useCallback, useEffect, type Dispatch, type SetStateAction } from "react";
import { communications } from "@/lib/communications-api";
import type { Candidate, Channel, Communication } from "@/types/communications";
import type { useCommunicationsWorkspace } from "./use-workspace";
import { CommunicationComposer } from "./composer";
import { NewCommunication } from "./workspace-controls";

type Workspace = ReturnType<typeof useCommunicationsWorkspace>;

export function ChannelComposition({ workspace, token, channel, canEdit, superAdmin }: {
  workspace: Workspace; token: string; channel: Channel; canEdit: boolean; superAdmin: boolean;
}) {
  const update = useMessageUpdate(workspace.setMessage, workspace.reload);
  const { message } = workspace;
  return <aside aria-label="Composizione avviso" className="min-w-0 rounded-2xl border border-[#d8dfd3] bg-[#f7f9f5] p-3">
    <DispatchUpdates token={token} items={workspace.data.items} message={message} onChange={update} />
    {message
      ? <CommunicationComposer key={`${message.id}:${message.version}`} token={token} message={message} accounts={workspace.data.accounts} canEdit={canEdit && (!message.eligibility_override || superAdmin)} onChange={update} />
      : <NewCommunication superAdmin={superAdmin} key={workspace.selected?.id} token={token} workspace={workspace} channel={channel} canEdit={canEdit} />}
  </aside>;
}

type Update = (message: Communication) => void;
const pending = new Set(["queued", "sending"]);

function useMessageUpdate(setMessage: Dispatch<SetStateAction<Communication | null>>, reload: () => void): Update {
  return useCallback((next) => {
    setMessage(current => current?.id === next.id ? next : current);
    reload();
  }, [setMessage, reload]);
}

function DispatchUpdates({ token, items, message, onChange }: {
  token: string; items: Candidate[]; message: Communication | null; onChange: Update;
}) {
  const states = new Map(items.map(item => [item.message_id, item.communication_state]));
  if (message) states.set(message.id, message.state);
  return <>{Array.from(states, ([id, state]) =>
    id && state && pending.has(state)
      ? <WatchDispatch key={id} token={token} id={id} state={state} onChange={onChange} />
      : null)}</>;
}

function WatchDispatch({ token, id, state, onChange }: { token: string; id: string; state: string; onChange: Update }) {
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const next = await communications<Communication>(token, `/messages/${id}`, undefined, undefined, signal);
        if (!signal.aborted && next.state !== state) onChange(next);
      } catch {
        // A failed status read leaves the last confirmed state visible until the next check.
      }
      if (!signal.aborted) timer = setTimeout(check, 3000);
    }
    timer = setTimeout(check, 3000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, id, state, onChange]);
  return null;
}
