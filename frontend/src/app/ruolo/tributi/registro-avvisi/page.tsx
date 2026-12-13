"use client";

import { RuoloModulePage } from "@/components/ruolo/module-page";
import { NoticeRegisterWorkspace } from "@/components/ruolo/notice-register/workspace";

export default function NoticeRegisterPage() {
  return <RuoloModulePage title="Notifiche e recupero (STEP)" description="Storico documenti, notifiche e verifiche STEP." breadcrumb="Notifiche e recupero (STEP)" requiredSection="ruolo.tributi.view">
    <NoticeRegisterWorkspace />
  </RuoloModulePage>;
}
