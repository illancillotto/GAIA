import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";

import { UtenzeDocumentPreviewBody } from "@/components/utenze/utenze-document-preview-body";
import type { DocumentPreviewKind } from "@/lib/document-preview";

// R165: direct contract of the preview body shared by the subject detail page and
// UtenzeSubjectsSection (both callers are also covered end to end by their suites).

type BodyProps = Parameters<typeof UtenzeDocumentPreviewBody>[0];

const baseProps: BodyProps = {
  filename: "documento.bin",
  url: "blob:r165",
  kind: "download",
  isLoading: false,
  error: null,
  html: null,
  sheets: [],
  text: null,
};

function renderBody(overrides: Partial<BodyProps>): HTMLElement {
  const { container } = render(<UtenzeDocumentPreviewBody {...baseProps} {...overrides} />);
  const body = container.firstElementChild as HTMLElement;
  expect(body).toHaveClass("flex-1 overflow-hidden px-6 py-4");
  return body;
}

afterEach(() => {
  cleanup();
});

describe("UtenzeDocumentPreviewBody (R165)", () => {
  const kinds: DocumentPreviewKind[] = ["pdf", "image", "docx", "spreadsheet", "text", "download"];

  test.each(kinds)("shows only the loading message while loading a %s preview", (kind) => {
    const body = renderBody({ kind, isLoading: true });
    expect(body.children).toHaveLength(1);
    expect(body).toHaveTextContent("Caricamento anteprima...");
  });

  test.each(kinds)("shows only the error message when a %s preview fails", (kind) => {
    const body = renderBody({ kind, error: "Errore R165" });
    expect(body.children).toHaveLength(1);
    expect(body.firstElementChild).toHaveClass("text-sm text-red-600");
    expect(body).toHaveTextContent("Errore R165");
  });

  test("shows both loading and error messages when both are set, without content", () => {
    const body = renderBody({ kind: "text", text: "contenuto", isLoading: true, error: "Errore R165" });
    expect(Array.from(body.children).map((child) => child.textContent)).toEqual(["Caricamento anteprima...", "Errore R165"]);
  });

  test.each(["pdf", "image", "download"] as DocumentPreviewKind[])("renders nothing for %s without an object URL", (kind) => {
    const body = renderBody({ kind, url: null });
    expect(body.children).toHaveLength(0);
  });

  test("renders the pdf in an iframe titled with the filename", () => {
    const body = renderBody({ kind: "pdf", filename: "atto.pdf" });
    const frame = body.querySelector("iframe");
    expect(frame).toHaveAttribute("src", "blob:r165");
    expect(frame).toHaveAttribute("title", "atto.pdf");
    expect(frame).toHaveClass("h-full min-h-[70vh] w-full rounded-xl border border-gray-200");
  });

  test("renders the image with the filename as alt text", () => {
    const body = renderBody({ kind: "image", filename: "foto.png" });
    const image = body.querySelector("img");
    expect(image).toHaveAttribute("alt", "foto.png");
    expect(image).toHaveAttribute("src", "blob:r165");
    expect(image).toHaveClass("max-h-full max-w-full rounded-lg object-contain");
  });

  test("renders the download fallback with a link named after the file", () => {
    const body = renderBody({ kind: "download", filename: "archivio.zip" });
    expect(body).toHaveTextContent("Anteprima inline non disponibile per questo formato.");
    const link = body.querySelector("a");
    expect(link).toHaveTextContent("Scarica documento");
    expect(link).toHaveAttribute("href", "blob:r165");
    expect(link).toHaveAttribute("download", "archivio.zip");
  });

  test("renders docx html, and its empty fallback, without needing the object URL", () => {
    const withHtml = renderBody({ kind: "docx", url: null, html: "<p>Ciao <strong>R165</strong></p>" });
    expect(withHtml.querySelector(".prose")?.innerHTML).toBe("<p>Ciao <strong>R165</strong></p>");
    cleanup();

    const empty = renderBody({ kind: "docx", url: null, html: "" });
    expect(empty).toHaveTextContent("Nessun contenuto leggibile disponibile per questo file DOCX.");
  });

  test("renders spreadsheet sheets, empty sheets, empty cells and the no-data fallback", () => {
    const body = renderBody({
      kind: "spreadsheet",
      url: null,
      sheets: [
        { name: "Dati", rows: [["a", ""], ["", "1"]] },
        { name: "Vuoto", rows: [] },
      ],
    });
    const sections = body.querySelectorAll("section");
    expect(sections).toHaveLength(2);
    expect(Array.from(sections[0].querySelectorAll("td")).map((cell) => cell.textContent)).toEqual(["a", "—", "—", "1"]);
    expect(sections[1]).toHaveTextContent("Foglio senza celle valorizzate.");
    cleanup();

    const none = renderBody({ kind: "spreadsheet", url: null, sheets: [] });
    expect(none).toHaveTextContent("Nessun dato tabellare leggibile disponibile per questo file.");
  });

  test("renders text content, and its empty fallback, without needing the object URL", () => {
    const withText = renderBody({ kind: "text", url: null, text: "riga1\nriga2" });
    expect(withText.querySelector("pre")?.textContent).toBe("riga1\nriga2");
    cleanup();

    const empty = renderBody({ kind: "text", url: null, text: null });
    expect(empty.querySelector("pre")).toHaveTextContent("File di testo vuoto.");
  });
});
