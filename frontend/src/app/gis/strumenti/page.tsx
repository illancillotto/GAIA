"use client";

import { ADMIN_ROLES, AdminOnlyRedirect } from "@/components/app/admin-only-redirect";
import { ProtectedPage } from "@/components/app/protected-page";
import { getStoredAccessToken } from "@/lib/auth";

import { GisToolsWorkspace } from "./tools-workspace";

function GisToolsContent() {
  return (
    <ProtectedPage
      title="Strumenti GIS"
      description="Import guidati, attività persistenti e strumenti tecnici per amministratori."
      breadcrumb="GIS Platform / Strumenti"
      requiredModule="gis"
      requiredRoles={ADMIN_ROLES}
    >
      <div className="gis-touch-targets">
        <GisToolsWorkspace token={getStoredAccessToken()} />
      </div>
    </ProtectedPage>
  );
}

export default function GisToolsPage() {
  return (
    <AdminOnlyRedirect to="/gis/catalogo">
      <GisToolsContent />
    </AdminOnlyRedirect>
  );
}
