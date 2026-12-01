"use client";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { DeliveryRegister } from "@/components/communications/delivery-register";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

export default function RegisterPage() {
  const session = useSessionBootstrap();
  return <RuoloModulePage title="Registro invii e ricevute" description="Comunicazioni PEC ed email degli avvisi." requiredSection="ruolo.tributi.view">
    {session.status === "ready" && session.token && <DeliveryRegister token={session.token} />}
  </RuoloModulePage>;
}
