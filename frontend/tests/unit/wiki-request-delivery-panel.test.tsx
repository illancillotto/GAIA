import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, test, vi } from "vitest";

import { WikiRequestDeliveryPanel } from "@/features/wiki/WikiRequestDeliveryPanel";

type PanelProps = ComponentProps<typeof WikiRequestDeliveryPanel>;

const CARD_CLASS = "rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm text-gray-700";
const LABEL_CLASS = "text-xs font-semibold uppercase tracking-[0.18em] text-gray-400";
const FIELD_CLASS =
  "w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10";

function makeProps(overrides: Partial<PanelProps> = {}): PanelProps {
  return {
    externalTicketKey: null,
    externalTicketUrl: null,
    deliveryStatus: null,
    draftExternalTicketKey: "",
    draftExternalTicketUrl: "",
    draftDeliveryStatus: "discovery",
    draftDeliveryNotes: "",
    deliveryStatusOptions: [
      { value: "discovery", label: "Discovery" },
      { value: "released", label: "Rilasciata" },
    ],
    onExternalTicketKeyChange: vi.fn(),
    onExternalTicketUrlChange: vi.fn(),
    onDeliveryStatusChange: vi.fn(),
    onDeliveryNotesChange: vi.fn(),
    ...overrides,
  };
}

function summaryCards(container: HTMLElement): Element[] {
  return Array.from(container.firstElementChild!.children);
}

describe("WikiRequestDeliveryPanel", () => {
  test("renders the summary cards with n/d fallbacks", () => {
    const { container } = render(<WikiRequestDeliveryPanel {...makeProps()} />);

    expect(container.firstElementChild).toHaveAttribute("class", "grid gap-4 md:grid-cols-2 xl:grid-cols-4");
    const cards = summaryCards(container);
    expect(cards.map((card) => card.getAttribute("class"))).toEqual([CARD_CLASS, `${CARD_CLASS} md:col-span-2`, CARD_CLASS]);
    expect(cards.map((card) => card.children.length)).toEqual([2, 2, 2]);
    expect(cards.map((card) => card.children[0].tagName)).toEqual(["P", "P", "P"]);
    expect(cards.map((card) => card.children[0].getAttribute("class"))).toEqual([LABEL_CLASS, LABEL_CLASS, LABEL_CLASS]);
    expect(cards.map((card) => card.children[0].textContent)).toEqual(["Ticket esterno", "URL ticket", "Delivery"]);
    expect(cards.map((card) => card.children[1].tagName)).toEqual(["P", "P", "P"]);
    expect(cards.map((card) => card.children[1].getAttribute("class"))).toEqual(["mt-2 break-words", "mt-2 break-all", "mt-2 break-words"]);
    expect(cards.map((card) => card.children[1].textContent)).toEqual(["n/d", "n/d", "n/d"]);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  test("renders the summary values and the ticket link", () => {
    const { container } = render(
      <WikiRequestDeliveryPanel
        {...makeProps({
          externalTicketKey: "GAIA-9",
          externalTicketUrl: "https://tracker.test/GAIA-9",
          deliveryStatus: "planned",
        })}
      />,
    );

    const cards = summaryCards(container);
    expect(cards.map((card) => card.children[1].textContent)).toEqual(["GAIA-9", "https://tracker.test/GAIA-9", "planned"]);
    const link = screen.getByRole("link", { name: "https://tracker.test/GAIA-9" });
    expect(link).toBe(cards[1].children[1]);
    expect(link).toHaveAttribute("href", "https://tracker.test/GAIA-9");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");
    expect(link).toHaveAttribute("class", "mt-2 block break-all text-[#1D4E35] underline underline-offset-2");
  });

  test("renders the editable delivery form with labels, classes and placeholders", () => {
    const { container } = render(
      <WikiRequestDeliveryPanel
        {...makeProps({
          draftExternalTicketKey: "GAIA-1",
          draftExternalTicketUrl: "https://tracker.test/GAIA-1",
          draftDeliveryStatus: "released",
          draftDeliveryNotes: "note",
        })}
      />,
    );

    const form = container.children[1];
    expect(container.children).toHaveLength(2);
    expect(form).toHaveAttribute("class", "rounded-2xl border border-gray-200 bg-[#fafaf7] p-4");
    expect(form.children[0]).toHaveAttribute("class", "mb-3");
    expect(form.children[0].children[0]).toHaveAttribute("class", LABEL_CLASS);
    expect(form.children[0].children[0]).toHaveTextContent("Delivery");
    expect(form.children[0].children[1]).toHaveAttribute("class", "mt-1 text-sm text-gray-500");
    expect(form.children[0].children[1]).toHaveTextContent(
      "Collega la richiesta a un ticket esterno e tieni traccia dello stato di consegna.",
    );
    expect(form.children[1]).toHaveAttribute("class", "grid gap-4 md:grid-cols-2");
    expect(Array.from(form.children).map((child) => child.tagName)).toEqual(["DIV", "DIV", "LABEL", "LABEL"]);

    const labels = Array.from(container.querySelectorAll("label"));
    expect(labels.map((label) => label.getAttribute("class"))).toEqual([
      "space-y-2",
      "space-y-2",
      "mt-4 block space-y-2",
      "mt-4 block space-y-2",
    ]);
    expect(labels.map((label) => label.children.length)).toEqual([2, 2, 2, 2]);
    expect(labels.map((label) => label.children[0].tagName)).toEqual(["SPAN", "SPAN", "SPAN", "SPAN"]);
    expect(labels.map((label) => label.children[0].getAttribute("class"))).toEqual([
      LABEL_CLASS,
      LABEL_CLASS,
      LABEL_CLASS,
      LABEL_CLASS,
    ]);
    expect(labels.map((label) => label.children[0].textContent)).toEqual([
      "Ticket key",
      "Delivery status",
      "Ticket URL",
      "Note delivery",
    ]);

    const key = screen.getByLabelText("Ticket key");
    expect(key.tagName).toBe("INPUT");
    expect(key).toHaveValue("GAIA-1");
    expect(key).toHaveAttribute("placeholder", "GAIA-123");
    expect(key).toHaveAttribute("class", FIELD_CLASS);
    expect(key.getAttributeNames().sort()).toEqual(["class", "placeholder", "value"]);

    const url = screen.getByLabelText("Ticket URL");
    expect(url.tagName).toBe("INPUT");
    expect(url).toHaveValue("https://tracker.test/GAIA-1");
    expect(url).toHaveAttribute("placeholder", "https://tracker.example.com/browse/GAIA-123");
    expect(url).toHaveAttribute("class", FIELD_CLASS);
    expect(url.getAttributeNames().sort()).toEqual(["class", "placeholder", "value"]);

    const status = screen.getByLabelText("Delivery status");
    expect(status.tagName).toBe("SELECT");
    expect(status).toHaveValue("released");
    expect(status).toHaveAttribute("class", FIELD_CLASS);
    expect(Array.from(status.querySelectorAll("option")).map((option) => [option.value, option.textContent])).toEqual([
      ["discovery", "Discovery"],
      ["released", "Rilasciata"],
    ]);

    const notes = screen.getByLabelText("Note delivery");
    expect(notes.tagName).toBe("TEXTAREA");
    expect(notes).toHaveValue("note");
    expect(notes).toHaveAttribute("rows", "4");
    expect(notes).toHaveAttribute(
      "placeholder",
      "Link con delivery reale, milestone, branch, note di rilascio o motivazione del no-go.",
    );
    expect(notes).toHaveAttribute(
      "class",
      "w-full rounded-2xl border border-gray-200 px-3 py-3 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10",
    );
  });

  test("forwards each edit to its own handler with the raw value", () => {
    const props = makeProps();
    render(<WikiRequestDeliveryPanel {...props} />);

    fireEvent.change(screen.getByLabelText("Ticket key"), { target: { value: "GAIA-7" } });
    fireEvent.change(screen.getByLabelText("Ticket URL"), { target: { value: "https://tracker.test/GAIA-7" } });
    fireEvent.change(screen.getByLabelText("Delivery status"), { target: { value: "released" } });
    fireEvent.change(screen.getByLabelText("Note delivery"), { target: { value: "rilascio" } });

    expect(props.onExternalTicketKeyChange).toHaveBeenCalledTimes(1);
    expect(props.onExternalTicketKeyChange).toHaveBeenCalledWith("GAIA-7");
    expect(props.onExternalTicketUrlChange).toHaveBeenCalledTimes(1);
    expect(props.onExternalTicketUrlChange).toHaveBeenCalledWith("https://tracker.test/GAIA-7");
    expect(props.onDeliveryStatusChange).toHaveBeenCalledTimes(1);
    expect(props.onDeliveryStatusChange).toHaveBeenCalledWith("released");
    expect(props.onDeliveryNotesChange).toHaveBeenCalledTimes(1);
    expect(props.onDeliveryNotesChange).toHaveBeenCalledWith("rilascio");
  });
});
