import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { AppShellProvider } from "@/components/layout/app-shell-context";
import { AvvisoRegisterLink } from "@/components/ruolo/notice-register/avviso-register-link";

function show(sections: string[], newTab: boolean) {
  render(<AppShellProvider currentUser={null} grantedSectionKeys={sections}><AvvisoRegisterLink avvisoId="a-1" newTab={newTab} /></AppShellProvider>);
}

test("hides the register link without the tributi permission", () => {
  show(["ruolo.avvisi"], false);
  expect(screen.queryByRole("link")).toBeNull();
});

test.each([[true, "_blank"], [false, null]])("links to the notice documents (new tab: %s)", (newTab, target) => {
  show(["ruolo.tributi.view"], newTab);
  const link = screen.getByRole("link", { name: "Vedi notifiche e recupero di questo avviso" });
  expect(link).toHaveAttribute("href", "/ruolo/tributi/registro-avvisi?avviso=a-1");
  expect(link.getAttribute("target")).toBe(target);
});
