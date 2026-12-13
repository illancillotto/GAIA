import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

import { OperazioniWorkspaceModal } from "@/components/operazioni/workspace-modal";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
});

describe("OperazioniWorkspaceModal", () => {
  test("renders nothing and leaves the body untouched when closed", () => {
    const onClose = vi.fn();
    document.body.style.overflow = "auto";
    const { container } = render(
      <OperazioniWorkspaceModal open={false} href="/operazioni/mezzi" title="Mezzi" onClose={onClose} />,
    );

    expect(container).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe("auto");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  test("renders nothing when open without an href", () => {
    const onClose = vi.fn();
    const { container } = render(
      <OperazioniWorkspaceModal open href={null} title="Mezzi" onClose={onClose} />,
    );

    expect(container).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe("");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  test("renders the workspace with the default description and an embedded iframe", () => {
    const onClose = vi.fn();
    render(<OperazioniWorkspaceModal open href="/operazioni/mezzi?tab=a#top" title="Mezzi" onClose={onClose} />);

    expect(screen.getByText("Workspace rapido")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Mezzi" })).toBeInTheDocument();
    expect(
      screen.getByText("Flusso aperto in modale per non perdere il contesto della dashboard."),
    ).toBeInTheDocument();

    const link = screen.getByRole("link", { name: "Apri pagina" });
    expect(link).toHaveAttribute("href", "/operazioni/mezzi?tab=a#top");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");

    const frame = screen.getByTitle("Mezzi");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("src", "/operazioni/mezzi?tab=a&embedded=1#top");
    expect(screen.getByText("Caricamento workspace.")).toBeInTheDocument();
  });

  test("renders a custom description, including an empty one", () => {
    const { rerender } = render(
      <OperazioniWorkspaceModal open href="/x" title="X" description="Dettaglio" onClose={vi.fn()} />,
    );
    expect(screen.getByText("Dettaglio")).toBeInTheDocument();

    rerender(<OperazioniWorkspaceModal open href="/x" title="X" description="" onClose={vi.fn()} />);
    expect(
      screen.queryByText("Flusso aperto in modale per non perdere il contesto della dashboard."),
    ).not.toBeInTheDocument();
  });

  test("hides the loader on frame load and shows it again when the source changes", () => {
    const onClose = vi.fn();
    const { rerender } = render(<OperazioniWorkspaceModal open href="/a" title="A" onClose={onClose} />);

    fireEvent.load(screen.getByTitle("A"));
    expect(screen.queryByText("Caricamento workspace.")).not.toBeInTheDocument();

    rerender(<OperazioniWorkspaceModal open href="/b" title="A" onClose={onClose} />);
    expect(screen.getByTitle("A")).toHaveAttribute("src", "/b?embedded=1");
    expect(screen.getByText("Caricamento workspace.")).toBeInTheDocument();
  });

  test("closes on Escape and on the Chiudi button, ignoring other keys", () => {
    const onClose = vi.fn();
    render(<OperazioniWorkspaceModal open href="/a" title="A" onClose={onClose} />);

    fireEvent.keyDown(window, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("locks body scroll while open and restores it on close", () => {
    const onClose = vi.fn();
    document.body.style.overflow = "scroll";
    const { rerender, unmount } = render(<OperazioniWorkspaceModal open href="/a" title="A" onClose={onClose} />);
    expect(document.body.style.overflow).toBe("hidden");

    rerender(<OperazioniWorkspaceModal open={false} href="/a" title="A" onClose={onClose} />);
    expect(document.body.style.overflow).toBe("scroll");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    rerender(<OperazioniWorkspaceModal open href="/a" title="A" onClose={onClose} />);
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("scroll");
  });

  test("builds the embedded path without window during server rendering", () => {
    vi.stubGlobal("window", undefined);

    const withQuery = renderToStaticMarkup(
      <OperazioniWorkspaceModal open href="/a?x=1" title="A" onClose={vi.fn()} />,
    );
    const withoutQuery = renderToStaticMarkup(
      <OperazioniWorkspaceModal open href="/b" title="B" onClose={vi.fn()} />,
    );

    expect(withQuery).toContain('src="/a?x=1&amp;embedded=1"');
    expect(withoutQuery).toContain('src="/b?embedded=1"');
  });
});
