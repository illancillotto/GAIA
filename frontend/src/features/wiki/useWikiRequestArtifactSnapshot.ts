import { useMemo } from "react";

import type { WikiRequestArtifact } from "@/types/api";

export function useWikiRequestArtifactSnapshot(artifacts: WikiRequestArtifact[]) {
  const uiSnapshotArtifact = useMemo(
    () => artifacts.find((item) => item.artifact_type === "ui_snapshot") ?? null,
    [artifacts],
  );
  const screenshotArtifact = useMemo(
    () => artifacts.find((item) => item.artifact_type === "screenshot") ?? null,
    [artifacts],
  );
  const screenshotMetaArtifact = useMemo(
    () => artifacts.find((item) => item.artifact_type === "screenshot_meta") ?? null,
    [artifacts],
  );
  const moduleSnapshot = useMemo(() => {
    const payload = uiSnapshotArtifact?.payload;
    if (!payload || typeof payload !== "object" || !("module_snapshot" in payload)) {
      return null;
    }
    const value = payload.module_snapshot;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  }, [uiSnapshotArtifact]);
  const moduleSnapshotEntity = useMemo(() => {
    const entity = moduleSnapshot?.entity;
    return entity && typeof entity === "object" ? (entity as Record<string, unknown>) : null;
  }, [moduleSnapshot]);
  const moduleSnapshotFilters = useMemo(() => {
    const filters = moduleSnapshot?.filters;
    return filters && typeof filters === "object" ? (filters as Record<string, unknown>) : null;
  }, [moduleSnapshot]);
  const moduleSnapshotActiveTabs = useMemo(() => {
    const tabs = moduleSnapshot?.active_tabs;
    return Array.isArray(tabs) ? tabs : [];
  }, [moduleSnapshot]);

  return {
    uiSnapshotArtifact,
    screenshotArtifact,
    screenshotMetaArtifact,
    moduleSnapshot,
    moduleSnapshotEntity,
    moduleSnapshotFilters,
    moduleSnapshotActiveTabs,
  };
}
