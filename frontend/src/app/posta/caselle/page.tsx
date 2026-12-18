"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { MailboxAdmin } from "@/features/posta/MailboxAdmin";

export default function PostaMailboxesPage() {
  return <ProtectedPage title="Caselle e accessi" description="Quali caselle copiare in GAIA e chi può consultarle." breadcrumb="Posta" requiredModule="posta" requiredRoles={["super_admin"]}>
    <MailboxAdmin />
  </ProtectedPage>;
}
