import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { TributiPaymentFilters } from "@/app/ruolo/tributi/payment-filters";

function renderFilters(openOnly: boolean, status = "") {
  const onOpenOnlyChange = vi.fn();
  const onStatus = vi.fn();
  render(<TributiPaymentFilters openOnly={openOnly} onOpenOnlyChange={onOpenOnlyChange} paymentStatusFilter={[status, onStatus]} />);
  return { onOpenOnlyChange, onStatus };
}

describe("filtro unico per lo stato di pagamento", () => {
  test("offre tutti gli stati e mostra quello scelto", () => {
    renderFilters(false, "overpaid");
    for (const name of ["Tutti gli stati", "Non pagati", "Pagamenti parziali", "Pagati", "Eccedenza", "Da verificare"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Eccedenza" })).toHaveAttribute("aria-pressed", "true");
  });

  test("scegliere i pagati spegne «Solo non pagati», così non restano nascosti", () => {
    const { onOpenOnlyChange, onStatus } = renderFilters(true);
    fireEvent.click(screen.getByRole("button", { name: "Pagati" }));
    expect(onStatus).toHaveBeenCalledWith("paid");
    expect(onOpenOnlyChange).toHaveBeenCalledWith(false);
  });

  test("non pagati, parziali e tutti lasciano la casella com'è", () => {
    const { onOpenOnlyChange, onStatus } = renderFilters(true);
    for (const name of ["Non pagati", "Pagamenti parziali", "Tutti gli stati"]) fireEvent.click(screen.getByRole("button", { name }));
    expect(onStatus.mock.calls.map(([value]) => value)).toEqual(["unpaid", "partial", ""]);
    expect(onOpenOnlyChange.mock.calls.every(([value]) => value === true)).toBe(true);
  });

  test("senza la casella attiva, scegliere i pagati la lascia spenta", () => {
    const { onOpenOnlyChange } = renderFilters(false);
    fireEvent.click(screen.getByRole("button", { name: "Pagati" }));
    expect(onOpenOnlyChange.mock.calls.every(([value]) => value === false)).toBe(true);
  });
});
