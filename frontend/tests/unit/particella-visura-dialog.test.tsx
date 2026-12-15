import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  token: "token" as string | null,
  download: vi.fn(),
  close: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => mocks.token }));
vi.mock("@/lib/api", () => ({ downloadCatastoDocumentBlob: mocks.download }));

import { ParticellaVisuraDialog } from "@/app/catasto/particelle/[id]/particella-visura-dialog";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const pdf = new Blob(["%PDF"], { type: "application/pdf" });

describe("ParticellaVisuraDialog", () => {
  beforeEach(() => {
    mocks.token = "token";
    mocks.close.mockReset();
    mocks.download.mockReset().mockResolvedValue(pdf);
    URL.createObjectURL = vi.fn(() => "blob:visura");
    URL.revokeObjectURL = vi.fn();
  });

  test("shows the PDF inline with download and new tab actions", async () => {
    const { unmount } = render(<ParticellaVisuraDialog documentId="doc-1" title="Visura Sister" onClose={mocks.close} />);

    expect(screen.getByRole("status")).toHaveTextContent("Caricamento della visura…");
    expect(await screen.findByTitle("Visura Sister")).toHaveAttribute("src", "blob:visura");
    expect(mocks.download).toHaveBeenCalledWith("token", "doc-1");
    expect(screen.getByRole("link", { name: "Scarica" })).toHaveAttribute("download", "visura.pdf");
    expect(screen.getByRole("link", { name: "Apri in una nuova scheda" })).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("button", { name: "Chiudi" })).toHaveFocus();

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:visura");
  });

  test("closes with Escape, the close button and a click outside", () => {
    render(<ParticellaVisuraDialog documentId="doc-1" title="Visura Sister" onClose={mocks.close} />);

    fireEvent.keyDown(window, { key: "Enter" });
    expect(mocks.close).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    fireEvent.mouseDown(screen.getByRole("heading", { name: "Visura Sister" }));
    expect(mocks.close).toHaveBeenCalledTimes(2);
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(mocks.close).toHaveBeenCalledTimes(3);
  });

  test("explains a PDF that cannot be loaded", async () => {
    mocks.download.mockRejectedValue(new Error("404"));
    render(<ParticellaVisuraDialog documentId="doc-1" title="Visura Sister" onClose={mocks.close} />);
    expect(await screen.findByText(/Impossibile caricare la visura/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Scarica" })).not.toBeInTheDocument();
  });

  test("explains a missing session without downloading", () => {
    mocks.token = null;
    render(<ParticellaVisuraDialog documentId="doc-1" title="Visura Sister" onClose={mocks.close} />);
    expect(screen.getByText(/Impossibile caricare la visura/)).toBeInTheDocument();
    expect(mocks.download).not.toHaveBeenCalled();
  });

  test("ignores a download that ends after the dialog closed", async () => {
    const success = deferred<Blob>();
    const failure = deferred<Blob>();
    mocks.download.mockReturnValueOnce(success.promise).mockReturnValueOnce(failure.promise);
    const first = render(<ParticellaVisuraDialog documentId="doc-1" title="Visura Sister" onClose={mocks.close} />);
    first.unmount();
    await act(async () => success.resolve(pdf));
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    const second = render(<ParticellaVisuraDialog documentId="doc-2" title="Visura Sister" onClose={mocks.close} />);
    second.unmount();
    await act(async () => failure.reject(new Error("late")));
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });
});
