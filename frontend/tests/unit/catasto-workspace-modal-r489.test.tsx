import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { CatastoWorkspaceModal } from "@/components/catasto/workspace-modal";

const previewSpy = vi.fn();

vi.mock("@/components/catasto/distretti/distretto-preview-content", () => ({
  CatastoDistrettoPreviewContent: (props: {
    open: boolean;
    distrettoId: string;
    numDistretto: string | null;
    anno: number | null;
  }) => {
    previewSpy(props);
    return <div data-testid="distretto-preview">{props.distrettoId}</div>;
  },
}));

const DEFAULT_DESCRIPTION = "Flusso aperto in modale per non perdere il contesto della dashboard.";

afterEach(() => {
  previewSpy.mockClear();
  document.body.style.overflow = "";
});

describe("CatastoWorkspaceModal", () => {
  test("renders nothing when closed or without href", () => {
    const onClose = vi.fn();
    const { container, rerender } = render(
      <CatastoWorkspaceModal open={false} href="/catasto/x" title="T" onClose={onClose} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe("");

    rerender(<CatastoWorkspaceModal open={true} href={null} title="T" onClose={onClose} />);
    expect(container).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe("");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  test("renders header, embedded iframe and loading overlay until load", () => {
    render(
      <CatastoWorkspaceModal open={true} href="/catasto/pratiche?tab=a#sec" title="Pratica 12" onClose={vi.fn()} />,
    );

    expect(screen.getByText("Workspace rapido")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Pratica 12" })).toBeInTheDocument();
    expect(screen.getByText(DEFAULT_DESCRIPTION)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Indietro" })).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: "Chiudi" })).toHaveAttribute("type", "button");

    const iframe = screen.getByTitle("Pratica 12");
    expect(iframe.tagName).toBe("IFRAME");
    expect(iframe).toHaveAttribute("src", "/catasto/pratiche?tab=a&embedded=1#sec");
    expect(screen.getByText("Caricamento workspace.")).toBeInTheDocument();
    expect(screen.queryByTestId("distretto-preview")).not.toBeInTheDocument();

    fireEvent.load(iframe);
    expect(screen.queryByText("Caricamento workspace.")).not.toBeInTheDocument();
  });

  test("uses a custom description and replaces an existing embedded flag", () => {
    render(
      <CatastoWorkspaceModal
        open={true}
        href="/catasto/x?embedded=0"
        title="X"
        description="Descrizione custom"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText("Descrizione custom")).toBeInTheDocument();
    expect(screen.queryByText(DEFAULT_DESCRIPTION)).not.toBeInTheDocument();
    expect(screen.getByTitle("X")).toHaveAttribute("src", "/catasto/x?embedded=1");
  });

  test("shows the loading overlay again when the frame source changes", () => {
    const onClose = vi.fn();
    const { rerender } = render(<CatastoWorkspaceModal open={true} href="/catasto/a" title="A" onClose={onClose} />);
    fireEvent.load(screen.getByTitle("A"));
    expect(screen.queryByText("Caricamento workspace.")).not.toBeInTheDocument();

    rerender(<CatastoWorkspaceModal open={true} href="/catasto/b" title="A" onClose={onClose} />);
    expect(screen.getByTitle("A")).toHaveAttribute("src", "/catasto/b?embedded=1");
    expect(screen.getByText("Caricamento workspace.")).toBeInTheDocument();
  });

  test("renders children and skips the distretto preview", () => {
    render(
      <CatastoWorkspaceModal open={true} href="/catasto/distretti/abc?anno=2025" title="Distretto 08" onClose={vi.fn()}>
        <span>Contenuto figlio</span>
      </CatastoWorkspaceModal>,
    );
    const child = screen.getByText("Contenuto figlio");
    expect(child.parentElement).toHaveClass("mb-5");
    expect(screen.queryByTestId("distretto-preview")).not.toBeInTheDocument();
    expect(previewSpy).not.toHaveBeenCalled();
  });

  test("renders the distretto preview from href and title", () => {
    render(
      <CatastoWorkspaceModal open={true} href="/catasto/distretti/abc?anno=2025" title="Distretto  08 " onClose={vi.fn()} />,
    );
    const preview = screen.getByTestId("distretto-preview");
    expect(preview.parentElement).toHaveClass("mb-5");
    expect(previewSpy).toHaveBeenLastCalledWith({ open: true, distrettoId: "abc", numDistretto: "08", anno: 2025 });
  });

  test.each([
    ["/catasto/distretti/abc", "Mappa", { distrettoId: "abc", numDistretto: null, anno: null }],
    ["/catasto/distretti/abc?anno=xyz", "distretto 3", { distrettoId: "abc", numDistretto: "3", anno: null }],
  ])("derives fallback preview values for %s", (href, title, expected) => {
    render(<CatastoWorkspaceModal open={true} href={href} title={title} onClose={vi.fn()} />);
    expect(previewSpy).toHaveBeenLastCalledWith({ open: true, ...expected });
  });

  test("does not render the preview for non distretto detail paths", () => {
    render(<CatastoWorkspaceModal open={true} href="/catasto/distretti/abc/mappa" title="Distretto 1" onClose={vi.fn()} />);
    expect(screen.queryByTestId("distretto-preview")).not.toBeInTheDocument();
  });

  test("locks body scroll, closes on Escape and restores on unmount", () => {
    document.body.style.overflow = "auto";
    const onClose = vi.fn();
    const { unmount } = render(<CatastoWorkspaceModal open={true} href="/catasto/x" title="X" onClose={onClose} />);
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(window, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.body.style.overflow).toBe("auto");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("restores scroll and unmounts content when closed", () => {
    const onClose = vi.fn();
    const { container, rerender } = render(
      <CatastoWorkspaceModal open={true} href="/catasto/x" title="X" onClose={onClose} />,
    );
    rerender(<CatastoWorkspaceModal open={false} href="/catasto/x" title="X" onClose={onClose} />);
    expect(container).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe("");
  });

  test("Chiudi calls onClose and Indietro navigates the iframe history back", () => {
    const onClose = vi.fn();
    render(<CatastoWorkspaceModal open={true} href="/catasto/x" title="X" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    const iframe = screen.getByTitle("X") as HTMLIFrameElement;
    const back = vi.spyOn(iframe.contentWindow!.history, "back").mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole("button", { name: "Indietro" }));
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });
});
