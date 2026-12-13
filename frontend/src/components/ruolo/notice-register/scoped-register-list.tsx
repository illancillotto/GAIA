"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { RegisterView } from "@/types/notice-register";
import { panelClass } from "./presentation";
import { RegisterList } from "./register-list";

type Props = { token: string; view: RegisterView; onSelect: (id: string) => void };

function AvvisoScope({ avvisoId }: { avvisoId: string }) {
  return <div className={`${panelClass} flex flex-wrap items-center justify-between gap-3`}>
    <p>Sono mostrati solo i documenti collegati all&apos;avviso selezionato.</p>
    <div className="flex flex-wrap gap-2">
      <Link className="btn-secondary" href={`/ruolo/avvisi/${avvisoId}`}>Torna all&apos;avviso</Link>
      <Link className="btn-secondary" href="/ruolo/tributi/registro-avvisi">Mostra tutti i documenti</Link>
    </div>
  </div>;
}

function ListFromUrl(props: Props) {
  const avvisoId = useSearchParams().get("avviso") ?? "";
  return <div className="space-y-4">
    {avvisoId && <AvvisoScope avvisoId={avvisoId} />}
    <RegisterList key={avvisoId} {...props} avvisoId={avvisoId} />
  </div>;
}

/** Register list, limited to one notice when the URL carries `?avviso=<id>`. */
export function ScopedRegisterList(props: Props) {
  return <Suspense fallback={<p role="status">Caricamento elenco...</p>}><ListFromUrl {...props} /></Suspense>;
}
