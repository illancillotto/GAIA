import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import ParcelPopupPanel from "@/components/catasto/gis/ParcelPopupPanel";
import { isParcelPreview } from "@/app/catasto/gis/parcel-popup-presentation";
import type { ParticellaPopupData } from "@/types/gis";

function panel(loading?: boolean) {
  const onClose = vi.fn();
  render(
    <ParcelPopupPanel title="A357-1-10" location="A357 · Fg. 1 · Part. 10" badgeClass="" badgeLabel="In ruolo"
      anomalies={0} onClose={onClose} loading={loading}>
      <p>Titolare: Rossi Mario</p>
    </ParcelPopupPanel>,
  );
  return onClose;
}

describe("ParcelPopupPanel", () => {
  test("shows the heading at once and the rest when the card arrives", () => {
    panel(true);
    expect(screen.getByText("A357-1-10")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento della scheda...");
    expect(screen.queryByText("Titolare: Rossi Mario")).not.toBeInTheDocument();
  });

  test("shows the full card by default", () => {
    const onClose = panel();
    expect(screen.getByText("Titolare: Rossi Mario")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Chiudi dettaglio particella GIS"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("recognises provisional cards", () => {
    expect(isParcelPreview({ is_preview: true } as unknown as ParticellaPopupData)).toBe(true);
    expect(isParcelPreview({} as ParticellaPopupData)).toBe(false);
  });
});
