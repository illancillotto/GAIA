"use client";

import { useParams } from "next/navigation";
import { Fragment } from "react";

import SchedaTerritorialeActions from "@/components/catasto/gis/SchedaTerritorialeActions";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

import { ParticellaSisterVisura } from "./particella-sister-visura";

export function ParticellaDocumentActions({ displayedParcelId }: { displayedParcelId: string }) {
  const params = useParams<{ id: string }>();
  const session = useSessionBootstrap();
  const particellaId = params.id && params.id === displayedParcelId ? params.id : null;

  return (
    <Fragment key={particellaId}>
      {particellaId ? <ParticellaSisterVisura particellaId={particellaId} /> : null}
      <SchedaTerritorialeActions
        token={session.token}
        particellaId={particellaId}
        currentUser={session.currentUser}
      />
    </Fragment>
  );
}
