"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { getStoredAccessToken } from "@/lib/auth";

import { PeopleMaps } from "./people-maps";
import { TechnicalTools } from "./technical-tools";

export default function GisAdministrationPage() {
  const token = getStoredAccessToken();
  return (
    <ProtectedPage title="Chi vede le mappe" description="Scegli una persona e metti la spunta alle mappe che può vedere."
      breadcrumb="GIS Platform / Chi vede le mappe" requiredModule="gis" requiredRoles={["admin", "super_admin"]}>
      <div className="gis-touch-targets space-y-8">
        <PeopleMaps token={token} />
        <TechnicalTools token={token} />
      </div>
    </ProtectedPage>
  );
}
