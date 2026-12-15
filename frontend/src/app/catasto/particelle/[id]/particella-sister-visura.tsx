import { useEffect, useState } from "react";

import { request } from "@/lib/api/core";
import { getStoredAccessToken } from "@/lib/auth";
import { formatDateTime } from "@/lib/presentation";

import { ParticellaVisuraButton } from "./particella-visura-dialog";

type SisterVisura = { id: string; created_at: string };

export function ParticellaSisterVisura({ particellaId }: { particellaId: string }) {
  const [visura, setVisura] = useState<SisterVisura | null>(null);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;

    const controller = new AbortController();
    void request<SisterVisura | null>(`/catasto/particelle/${particellaId}/visura-sister`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).then((document) => {
      if (!controller.signal.aborted) setVisura(document);
    }).catch(() => {
      // The archive lookup is optional for viewing the parcel.
    });

    return () => controller.abort();
  }, [particellaId]);

  if (!visura) return null;

  return (
    <section className="w-full sm:w-auto" aria-label="Visura Sister">
      <ParticellaVisuraButton documentId={visura.id} title={`Visura Sister · ${formatDateTime(visura.created_at)}`} />
      <p className="mt-1 text-xs text-gray-600">Sister · {formatDateTime(visura.created_at)}</p>
    </section>
  );
}
