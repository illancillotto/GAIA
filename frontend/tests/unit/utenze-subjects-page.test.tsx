import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";

import UtenzeSubjectsPage from "@/app/utenze/subjects/page";

vi.mock("@/components/utenze/utenze-module-page", () => ({
  UtenzeModulePage: ({ title, children }: { title: string; children: (context: { token: string }) => ReactNode }) => (
    <main><h1>{title}</h1>{children({ token: "token-di-prova" })}</main>
  ),
}));
vi.mock("@/components/utenze/utenze-subjects-section", () => ({
  UtenzeSubjectsSection: ({ token }: { token: string }) => <p>Elenco con {token}</p>,
}));

test("shows the contributor list on its own page", () => {
  render(<UtenzeSubjectsPage />);
  expect(screen.getByRole("heading", { name: "Elenco contribuenti" })).toBeInTheDocument();
  expect(screen.getByText("Elenco con token-di-prova")).toBeInTheDocument();
});
