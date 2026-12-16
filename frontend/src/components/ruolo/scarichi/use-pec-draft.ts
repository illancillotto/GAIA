"use client";

import { useState } from "react";

import { communications } from "@/lib/communications-api";
import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { Communication } from "@/types/communications";
import type { DispatchRow, ExtraDispatch, ScarichiNotice } from "@/types/ruolo-scarichi";
import { useCommand } from "./shared";

export const ADDITIONAL = "pec_additional";

/** The PEC of one notice at a time. Drafts are created by a click, never by opening a page. */
export function usePecDraft(token: string, onChange: () => void) {
  const [message, setMessage] = useState<Communication | null>(null);
  const command = useCommand(onChange);
  const create = async (notice: ScarichiNotice, body: object = {}) => setMessage(await sendScarichi<Communication>(token, "POST", `/notices/${notice.id}/pec`, { channel: "pec", ...body }));
  const load = (id: string) => void command.run(async () => setMessage(await communications<Communication>(token, `/messages/${id}`)));
  const write = (notice: ScarichiNotice) => void command.run(() => create(notice));
  const open = (notice: ScarichiNotice, row: DispatchRow | undefined) => {
    setMessage(null);
    const current = row?.message?.state === "failed" || row?.rewritable ? null : row?.message;
    if (current) load(current.id);
    // A main PEC still to decide or missing is not written: the additional ones may still leave.
    else if (notice.protocol_reference && !row?.blocker) write(notice);
  };
  const register = (notice: ScarichiNotice, reference: string) => void command.run(async () => {
    await sendScarichi(token, "PUT", `/notices/${notice.id}/protocol`, { reference });
    onChange();
    await create(notice);
  });
  const openExtra = (notice: ScarichiNotice, extra: ExtraDispatch) => {
    const current = extra.message?.state === "failed" ? null : extra.message;
    if (current) load(current.id);
    else void command.run(() => create(notice, additionalBody(message, notice, extra.address)));
  };
  const restart = (notice: ScarichiNotice, current: Communication) => void command.run(async () => {
    await communications(token, `/messages/${current.id}/cancel`, { expected_version: current.version }, "POST");
    setMessage(null);
    await create(notice, current.purpose === ADDITIONAL ? { additional: true, recipient: current.recipient } : {});
  });
  return { message, setMessage, command, open, openExtra, write, register, restart };
}

/** Same subject and text as the main PEC being written, otherwise the common message. */
function additionalBody(current: Communication | null, notice: ScarichiNotice, recipient: string) {
  const main = current?.source_entity_id === notice.id && current.purpose !== ADDITIONAL ? { subject: current.subject, body: current.body } : {};
  return { additional: true, recipient, ...main };
}

export type PecDraft = ReturnType<typeof usePecDraft>;
