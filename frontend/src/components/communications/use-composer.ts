"use client";
import { useCallback, useState } from "react";
import { communications, uploadAttachment } from "@/lib/communications-api";
import type { Communication } from "@/types/communications";

type Props = { token: string; message: Communication; canEdit: boolean; onChange: (message: Communication) => void };
export function useComposer({ token, message, canEdit, onChange }: Props) {
  const [form, setForm] = useState({ account_id: message.account_id, recipient: message.recipient, subject: message.subject, body: message.body });
  const [rendered, setRendered] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState({ busy: false, error: "" });
  const dirty = Object.entries(form).some(([key, value]) => value !== message[key as keyof typeof form]);
  const editable = canEdit && ["draft", "ready", "approved"].includes(message.state);
  const ready = !dirty && message.attachments.length > 0 && message.attachments.every((part) => rendered[part.id]);
  const onRender = useCallback((id: string, ok: boolean) => setRendered((current) => ({ ...current, [id]: ok })), []);
  function change(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  async function action(name: string) {
    setStatus({ busy: true, error: "" });
    try {
      onChange(await submitCommand(token, message, name, form));
      setStatus({ busy: false, error: "" });
    } catch (error) { setStatus({ busy: false, error: error instanceof Error ? error.message : "Operazione fallita" }); }
  }
  async function upload(file: File) {
    setStatus({ busy: true, error: "" });
    try {
      onChange(await uploadAttachment(token, message.id, message.version, file));
      setStatus({ busy: false, error: "" });
    } catch (error) { setStatus({ busy: false, error: error instanceof Error ? error.message : "Caricamento fallito" }); }
  }
  return { form, status, dirty, editable, ready, onRender, change, action, upload };
}

export async function submitCommand(token: string, message: Communication, name: string, form: Record<string, string>) {
  const path = `/messages/${message.id}`;
  const payload = commandPayload(name, message.version, form);
  if (name === "save") return communications<Communication>(token, path, payload, "PATCH");
  if (name === "dispatch") {
    await communications(token, `${path}/dispatch`, payload, "POST");
    return { ...message, state: "queued" };
  }
  return communications<Communication>(token, `${path}/${name}`, payload, "POST");
}

function commandPayload(name: string, version: number, form: Record<string, string>) {
  if (name === "save") return { ...form, expected_version: version };
  if (name === "approve") return { expected_version: version, confirmed: true };
  return { expected_version: version };
}
