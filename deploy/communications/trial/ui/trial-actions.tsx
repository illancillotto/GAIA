"use client";

import type { ComponentProps } from "react";
import type { ComposerForm } from "@/components/communications/composer-form";

export function TrialActions({ message, controller }: Pick<ComponentProps<typeof ComposerForm>, "message" | "controller">) {
  const { action, dirty, editable, status } = controller;
  return <div className="flex flex-wrap gap-2">
    <button className="btn-secondary" disabled={status.busy || !editable || !dirty} onClick={() => void action("save")}>Salva bozza</button>
    <button className="btn-primary" disabled={status.busy || !editable || dirty} onClick={() => void action("trial-dispatch")}>
      Invia {message.channel === "pec" ? "PEC" : "Email"}
    </button>
    <button className="btn-secondary" disabled={status.busy || !["draft", "ready", "approved", "queued", "failed"].includes(message.state)} onClick={() => void action("cancel")}>Annulla comunicazione</button>
  </div>;
}
