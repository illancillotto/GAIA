"use client";

import { useEffect, useState } from "react";
import { registerError } from "./client";
import { loadRegisterPdf } from "./import-client";

/** Read on request from the NAS: nothing is fetched until the operator asks. */
export function PdfPreview({ token, path, name }: { token: string; path: string; name: string }) {
  const [state, setState] = useState<{ url?: string; error?: string; loading?: boolean }>({});
  const { url } = state;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  async function open() {
    setState({ loading: true });
    try { setState({ url: URL.createObjectURL(await loadRegisterPdf(token, path)) }); }
    catch (error) { setState({ error: registerError(error) }); }
  }
  return <div className="mt-3 space-y-3">
    <button type="button" className="btn-secondary" disabled={state.loading} onClick={url ? () => setState({}) : open}>{state.loading ? "Lettura dal NAS..." : url ? "Chiudi PDF" : "Apri PDF"}</button>
    {state.error && <p role="alert" className="text-sm text-rose-800">{state.error}</p>}
    {url && <><a className="ml-3 text-sm font-semibold text-[#1D4E35] underline" download={name} href={url}>Scarica {name}</a>
      <iframe className="h-[65vh] w-full border" src={url} title={`PDF ${name}`} /></>}
  </div>;
}
