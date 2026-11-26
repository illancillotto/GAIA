import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  id: "parcel-1" as unknown,
  actions: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: mocks.id }),
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/lib/use-session-bootstrap", () => ({
  useSessionBootstrap: () => ({
    token: "token",
    currentUser: { enabled_modules: ["gis"], role: "viewer" },
  }),
}));

vi.mock("@/components/catasto/gis/SchedaTerritorialeActions", () => ({
  default: (props: object) => {
    mocks.actions(props);
    return <div data-testid="sheet-actions" />;
  },
}));
vi.mock("@/app/catasto/particelle/[id]/particella-sister-visura", () => ({
  ParticellaSisterVisura: ({ particellaId }: { particellaId: string }) => <a href={`/${particellaId}`}>Visura</a>,
}));

import { ParticellaDocumentActions } from "@/app/catasto/particelle/[id]/particella-detail-actions";

describe("ParticellaDocumentActions", () => {
  beforeEach(() => {
    mocks.id = "parcel-1";
    mocks.actions.mockClear();
  });

  test("binds both documents to the route parcel", () => {
    render(<ParticellaDocumentActions displayedParcelId="parcel-1" />);
    expect(screen.getByRole("link", { name: "Visura" })).toHaveAttribute("href", "/parcel-1");
    expect(mocks.actions).toHaveBeenLastCalledWith(expect.objectContaining({
      token: "token",
      particellaId: "parcel-1",
      currentUser: { enabled_modules: ["gis"], role: "viewer" },
    }));
  });

  test.each(["", 7, "parcel-2"])("rejects a route parcel id that does not match the summary", (id) => {
    mocks.id = id;
    render(<ParticellaDocumentActions displayedParcelId="parcel-1" />);
    expect(screen.queryByRole("link", { name: "Visura" })).not.toBeInTheDocument();
    expect(mocks.actions).toHaveBeenLastCalledWith(expect.objectContaining({ particellaId: null }));
  });
});
