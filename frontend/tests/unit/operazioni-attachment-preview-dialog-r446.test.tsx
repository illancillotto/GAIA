import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ imageProps: vi.fn() }));

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    mocks.imageProps(props);
    return <span data-testid="next-image" data-src={String(props.src)} />;
  },
}));

import { OperazioniAttachmentPreviewDialog } from "@/components/operazioni/attachment-preview-dialog";

type Props = Parameters<typeof OperazioniAttachmentPreviewDialog>[0];

function renderDialog(overrides: Partial<Props> = {}) {
  const onClose = vi.fn();
  const view = render(
    <OperazioniAttachmentPreviewDialog
      open
      title="Allegato.bin"
      url="blob:preview-1"
      mimeType={null}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { ...view, onClose };
}

const FALLBACK_TITLE = "Anteprima non disponibile";
const FALLBACK_BODY = "Questo formato non è visualizzabile inline. Usa il download dalla scheda dettaglio.";

function bodyOf(container: HTMLElement) {
  const body = container.querySelector(".min-h-0.flex-1");
  expect(body).not.toBeNull();
  return body as HTMLElement;
}

describe("OperazioniAttachmentPreviewDialog (R446 characterization)", () => {
  test.each<[string, Partial<Props>]>([
    ["closed", { open: false, mimeType: "application/pdf" }],
    ["no url and no text", { url: null, textContent: null }],
    ["empty url and undefined text", { url: "" }],
    ["empty url and empty text", { url: "", textContent: "", mimeType: "text/plain" }],
  ])("renders nothing when %s", (_label, overrides) => {
    const { container } = renderDialog(overrides);
    expect(container).toBeEmptyDOMElement();
  });

  test("renders the dialog shell, header texts and close button", () => {
    const { onClose } = renderDialog({ mimeType: "application/pdf", title: "Verbale.pdf" });
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveClass("fixed", "inset-0", "z-[120]");
    expect(screen.getByText("Anteprima allegato")).toBeInTheDocument();
    expect(screen.getByText("Verbale.pdf")).toHaveClass("truncate");
    const close = screen.getByRole("button", { name: "Chiudi" });
    expect(close).toHaveAttribute("type", "button");
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("renders a PDF in an iframe titled after the attachment", () => {
    const { container } = renderDialog({ mimeType: "application/pdf", title: "Verbale.pdf" });
    const body = bodyOf(container);
    expect(body.children).toHaveLength(1);
    const frame = screen.getByTitle("Verbale.pdf");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("src", "blob:preview-1");
    expect(screen.queryByText(FALLBACK_TITLE)).not.toBeInTheDocument();
  });

  test("renders an image through next/image with fill and no optimization", () => {
    mocks.imageProps.mockClear();
    const { container } = renderDialog({ mimeType: "image/png", title: "Foto.png" });
    expect(bodyOf(container).children).toHaveLength(1);
    expect(screen.getByTestId("next-image")).toHaveAttribute("data-src", "blob:preview-1");
    expect(mocks.imageProps).toHaveBeenCalledWith(
      expect.objectContaining({
        src: "blob:preview-1",
        alt: "Foto.png",
        fill: true,
        unoptimized: true,
        className: "object-contain",
        sizes: "100vw",
      }),
    );
  });

  test("renders audio with controls and fallback text", () => {
    const { container } = renderDialog({ mimeType: "audio/mpeg" });
    const audio = container.querySelector("audio");
    expect(audio).toHaveAttribute("src", "blob:preview-1");
    expect(audio).toHaveAttribute("controls");
    expect(audio).toHaveTextContent("Il browser non supporta la riproduzione audio.");
    expect(bodyOf(container).children).toHaveLength(1);
  });

  test("renders video with controls and fallback text", () => {
    const { container } = renderDialog({ mimeType: "video/mp4" });
    const video = container.querySelector("video");
    expect(video).toHaveAttribute("src", "blob:preview-1");
    expect(video).toHaveAttribute("controls");
    expect(video).toHaveTextContent("Il browser non supporta la riproduzione video.");
    expect(bodyOf(container).children).toHaveLength(1);
  });

  test.each(["text/plain", "text/csv", "application/json", "application/ld+json", "application/xml"])(
    "renders %s text content in a pre block",
    (mimeType) => {
      const { container } = renderDialog({ mimeType, textContent: "riga 1\nriga 2" });
      const pre = container.querySelector("pre");
      expect(pre).not.toBeNull();
      expect(pre?.textContent).toBe("riga 1\nriga 2");
      expect(bodyOf(container).children).toHaveLength(1);
      expect(screen.queryByText(FALLBACK_TITLE)).not.toBeInTheDocument();
    },
  );

  test("renders text content even without a url", () => {
    const { container } = renderDialog({ url: null, mimeType: "text/plain", textContent: "solo testo" });
    expect(container.querySelector("pre")?.textContent).toBe("solo testo");
  });

  test("renders an empty pre block when the text content is an empty string and a url exists", () => {
    const { container } = renderDialog({ mimeType: "application/json", textContent: "" });
    expect(container.querySelector("pre")?.textContent).toBe("");
    expect(screen.queryByText(FALLBACK_TITLE)).not.toBeInTheDocument();
  });

  test.each<[string, Partial<Props>]>([
    ["unknown mime type", { mimeType: "application/zip" }],
    ["null mime type", { mimeType: null }],
    ["mime family without slash", { mimeType: "image" }],
    ["text mime without text content", { mimeType: "text/plain", textContent: null }],
    ["text mime with undefined text content", { mimeType: "application/xml" }],
    ["near-miss json mime type", { mimeType: "application/jsonx", textContent: "{}" }],
    ["case-sensitive pdf mime type", { mimeType: "application/PDF" }],
  ])("renders the fallback for %s", (_label, overrides) => {
    const { container } = renderDialog(overrides);
    const body = bodyOf(container);
    expect(body.children).toHaveLength(1);
    expect(screen.getByText(FALLBACK_TITLE)).toBeInTheDocument();
    expect(screen.getByText(FALLBACK_BODY)).toBeInTheDocument();
    expect(container.querySelector("iframe, [data-testid=next-image], audio, video, pre")).toBeNull();
  });

  test.each(["application/pdf", "image/png", "audio/mpeg", "video/mp4"])(
    "renders an empty body for %s without a url",
    (mimeType) => {
      const { container } = renderDialog({ url: null, mimeType, textContent: "contenuto" });
      expect(bodyOf(container)).toBeEmptyDOMElement();
      expect(screen.getByText("Anteprima allegato")).toBeInTheDocument();
    },
  );
});
