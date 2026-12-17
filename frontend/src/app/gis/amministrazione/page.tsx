"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { getStoredAccessToken } from "@/lib/auth";

import { PeopleMaps } from "./people-maps";

export default function GisAdministrationPage() {
  return (
    <ProtectedPage title="Chi vede le mappe" description="Clicca una persona e metti la spunta alle mappe che deve vedere."
      breadcrumb="GIS Platform / Chi vede le mappe" requiredModule="gis" requiredRoles={["admin", "super_admin"]}>
      <div className="gis-touch-targets">
        <PeopleMaps token={getStoredAccessToken()} />
      </div>
    </ProtectedPage>
  );
}
