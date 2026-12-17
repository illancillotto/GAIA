"use client";

import { useState } from "react";

import { GisAdministrationWorkspace } from "./administration-workspace";

/** Chiusi all'apertura: servono solo al CED e non devono distrarre chi assegna le mappe. */
export function TechnicalTools({ token }: { token: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-gray-200 pt-4">
      <button className="text-sm text-gray-500 underline" type="button" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        {open ? "Nascondi gli strumenti tecnici" : "Strumenti tecnici (solo CED)"}
      </button>
      {open ? <div className="mt-4"><GisAdministrationWorkspace token={token} /></div> : null}
    </div>
  );
}
