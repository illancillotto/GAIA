"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RuoloModulePage } from "@/components/ruolo/module-page";
import { DeliveryRegister } from "@/components/communications/delivery-register";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

export default function RegisterPage() {
  const session = useSessionBootstrap();
  return <RuoloModulePage title="Registro invii e ricevute" description="Comunicazioni PEC ed email degli avvisi." requiredSection="ruolo.tributi.view">
    {session.status === "ready" && session.token && <Suspense fallback={<p role="status">Caricamento registro…</p>}><RegisterContents token={session.token} /></Suspense>}
  </RuoloModulePage>;
}

function RegisterContents({ token }: { token: string }) {
  const search = useSearchParams();
  const channel = search.get("channel");
  return <DeliveryRegister key={search.toString()} token={token}
    initialView={search.get("view") === "receipts" ? "receipts" : "dispatches"}
    initialChannel={channel === "pec" || channel === "email" ? channel : ""} initialNotice={search.get("notice_number") || ""} />;
}
