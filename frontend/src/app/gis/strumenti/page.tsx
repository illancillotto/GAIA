"use client";

import { ADMIN_ROLES, AdminOnlyRedirect } from "@/components/app/admin-only-redirect";
import { ProtectedPage } from "@/components/app/protected-page";
import { getStoredAccessToken } from "@/lib/auth";

import { GisToolsWorkspace } from "./tools-workspace";

function GisToolsContent() {
  return (
    <ProtectedPage
      title="Strumenti tecnici"
      description="Servono al CED per caricare e gestire le mappe. Per guardarle basta il Catalogo mappe."
      breadcrumb="GIS Platform / Strumenti tecnici"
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
