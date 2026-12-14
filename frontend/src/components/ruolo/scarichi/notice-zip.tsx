"use client";

import { useState } from "react";

import { downloadScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { noticeZipName } from "./filenames";
import { ErrorNote, message } from "./shared";

type Props = { token: string; label: string; path: string; filename: string; ids?: string[] };

/** A ZIP of notice documents: the button waits for the archive and tells why it failed. */
export function ZipDownload({ token, label, path, filename, ids }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const download = () => {
    setBusy(true);
    setError(null);
    downloadScarichi(token, path, filename, ids).catch((failure: unknown) => setError(message(failure))).finally(() => setBusy(false));
  };
  return <>
    <button type="button" className="btn-secondary" disabled={busy} aria-busy={busy} onClick={download}>{busy ? "Preparazione dello ZIP..." : label}</button>
    <ErrorNote error={error} />
  </>;
}

/** The PDF of one notice and the files its PEC would carry, in one ZIP. */
export function NoticeZip({ token, notice, label = "Scarica ZIP" }: { token: string; notice: ScarichiNotice; label?: string }) {
  return <ZipDownload token={token} label={label} path={`/notices/${notice.id}/documents.zip`} filename={noticeZipName(notice)} />;
}

/** Every notice of the list, one folder each, in one ZIP. */
export function AllNoticesZip({ token, notices }: { token: string; notices: ScarichiNotice[] }) {
  const today = new Date();
  const day = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, "0")}${String(today.getDate()).padStart(2, "0")}`;
  const ids = notices.map((notice) => notice.id);
  return <ZipDownload token={token} label="Scarica tutti gli avvisi" path="/notices/documents.zip" filename={`avvisi_scarichi_${day}.zip`} ids={ids} />;
}
