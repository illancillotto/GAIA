import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { SisterWorkspace } from "@/components/elaborazioni/sister-workspace";

vi.mock("@/components/layout/app-shell-context", () => ({
  useAppShellContext: () => ({ currentUser: { role: "admin" } }),
}));
vi.mock("@/components/elaborazioni/request-workspace", () => ({
  ElaborazioneRequestWorkspace: () => <p>Richieste</p>,
}));
vi.mock("@/components/elaborazioni/sister-portal-health-workspace", () => ({
  SisterPortalHealthWorkspace: () => <p>Salute portale</p>,
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({ ElaborazioneWorkspaceModal: () => null }));

describe("avviso di servizio sospeso", () => {
  test.each([
    ["operations", "Richieste"],
    ["health", "Salute portale"],
  ] as const)("compare sopra la vista %s", (view, content) => {
    render(<SisterWorkspace initialView={view} />);
    const notice = screen.getByText("Servizio sospeso");
    expect(screen.getByText(/Per ora non si possono inviare nuove richieste/)).toBeInTheDocument();
    expect(notice.compareDocumentPosition(screen.getByText(content)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
