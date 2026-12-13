"use client";

import { useState } from "react";

import { communications } from "@/lib/communications-api";
import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { Communication } from "@/types/communications";
import type { DispatchRow, ScarichiNotice } from "@/types/ruolo-scarichi";
import { useCommand } from "./shared";

/** The PEC of one notice at a time. Drafts are created by a click, never by opening a page. */
export function usePecDraft(token: string, onChange: () => void) {
  const [message, setMessage] = useState<Communication | null>(null);
  const command = useCommand(onChange);
  const create = async (notice: ScarichiNotice) => setMessage(await sendScarichi<Communication>(token, "POST", `/notices/${notice.id}/pec`, { channel: "pec" }));
  const write = (notice: ScarichiNotice) => void command.run(() => create(notice));
  const open = (notice: ScarichiNotice, row: DispatchRow | undefined) => {
    setMessage(null);
    const current = row?.message?.state === "failed" ? null : row?.message;
    if (current) void command.run(async () => setMessage(await communications<Communication>(token, `/messages/${current.id}`)));
    else if (notice.protocol_reference) write(notice);
  };
  const register = (notice: ScarichiNotice, reference: string) => void command.run(async () => {
    await sendScarichi(token, "PUT", `/notices/${notice.id}/protocol`, { reference });
    onChange();
    await create(notice);
  });
  const restart = (notice: ScarichiNotice, current: Communication) => void command.run(async () => {
    await communications(token, `/messages/${current.id}/cancel`, { expected_version: current.version }, "POST");
    setMessage(null);
    await create(notice);
  });
  return { message, setMessage, command, open, write, register, restart };
}

export type PecDraft = ReturnType<typeof usePecDraft>;
