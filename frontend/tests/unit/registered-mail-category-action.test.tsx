import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  isAnomaly,
  RegisteredMailCategoryAction,
  RegisteredMailCategoryBadge,
} from "@/components/ruolo/registered-mail-category-action";
import type { CategorizedRegisteredMail } from "@/types/registered-mail-category";

const update = vi.hoisted(() => vi.fn());
vi.mock("@/lib/registered-mail-api", () => ({ updateRegisteredMailCategory: update }));

function mail(overrides: Partial<CategorizedRegisteredMail> = {}): CategorizedRegisteredMail {
  return {
    id: "mail-1",
    source_shipment_id: "10802280",
    avviso_id: null,
    category: null,
    ...overrides,
  } as CategorizedRegisteredMail;
}

describe("RegisteredMailCategoryAction", () => {
  beforeEach(() => update.mockReset().mockResolvedValue({ updated: 1, category: null }));

  test("is hidden without rights, token or for associated tax mails", () => {
    const { container, rerender } = render(<RegisteredMailCategoryAction canEdit={false} mail={mail()} onChanged={vi.fn()} token="t" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RegisteredMailCategoryAction canEdit mail={mail()} onChanged={vi.fn()} token={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RegisteredMailCategoryAction canEdit mail={mail({ avviso_id: "a" })} onChanged={vi.fn()} token="t" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RegisteredMailCategoryBadge mail={mail()} />);
    expect(container).toBeEmptyDOMElement();
  });

  test("classifies a whole shipment and removes the category", async () => {
    const onChanged = vi.fn();
    const { rerender } = render(<RegisteredMailCategoryAction canEdit mail={mail()} onChanged={onChanged} token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Segna l'intera spedizione" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(update).toHaveBeenCalledWith("t", {
      shipment_ids: ["10802280"],
      category: "riordino_fondiario",
      reason: "Spedizione 10802280 del Riordino fondiario",
    });

    rerender(<RegisteredMailCategoryAction canEdit mail={mail({ category: "riordino_fondiario" })} onChanged={onChanged} token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Togli categoria Riordino" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
    expect(update).toHaveBeenLastCalledWith("t", {
      mail_ids: ["mail-1"],
      category: null,
      reason: "Categoria Riordino rimossa dall'operatore",
    });
  });

  test("shows conflicts and generic failures", async () => {
    update.mockRejectedValueOnce(new Error("3 raccomandate non possono cambiare categoria")).mockRejectedValueOnce("boom");
    render(<RegisteredMailCategoryAction canEdit mail={mail()} onChanged={vi.fn()} token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Segna come Riordino" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("3 raccomandate non possono cambiare categoria");
    fireEvent.click(screen.getByRole("button", { name: "Segna come Riordino" }));
    expect(await screen.findByText("Categoria non aggiornata")).toBeInTheDocument();
  });

  test("classified mails are never anomalies", () => {
    expect(isAnomaly(mail({ match_status: "unmatched", category: "riordino_fondiario" }))).toBe(false);
    expect(isAnomaly(mail({ match_status: "unmatched" }))).toBe(true);
    expect(isAnomaly(mail({ match_status: "matched", anomaly_key: "x" }))).toBe(true);
    expect(isAnomaly(mail({ match_status: "matched", anomaly_key: null }))).toBe(false);
  });
});
