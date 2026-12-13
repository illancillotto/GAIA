import { render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { CatastoWorkspaceModalDistrettoPreview } from "@/components/catasto/workspace-modal-distretto-preview";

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

afterEach(() => {
  previewSpy.mockClear();
});

describe("CatastoWorkspaceModalDistrettoPreview", () => {
  test.each([
    [null, "Distretto 08"],
    ["", "Distretto 08"],
    ["/catasto/distretti/abc/mappa", "Distretto 08"],
    ["/catasto/particelle?anno=2025", "Distretto 08"],
  ])("renders nothing for href %j", (href, title) => {
    const { container } = render(<CatastoWorkspaceModalDistrettoPreview open={true} href={href} title={title} />);
    expect(container).toBeEmptyDOMElement();
    expect(previewSpy).not.toHaveBeenCalled();
  });

  test.each([
    ["/catasto/distretti/abc?anno=2025", "Distretto 08", { distrettoId: "abc", numDistretto: "08", anno: 2025 }],
    ["/catasto/distretti/abc?anno=2025", "Distretto 8", { distrettoId: "abc", numDistretto: "8", anno: 2025 }],
    ["/catasto/distretti/abc", "Mappa", { distrettoId: "abc", numDistretto: null, anno: null }],
    ["/catasto/distretti/abc?anno=xyz", "distretto 3", { distrettoId: "abc", numDistretto: "3", anno: null }],
  ])("passes the preview payload for %s titled %s without normalising the district number", (href, title, expected) => {
    const { getByTestId } = render(<CatastoWorkspaceModalDistrettoPreview open={false} href={href} title={title} />);
    expect(getByTestId("distretto-preview").parentElement).toHaveClass("mb-5");
    expect(previewSpy).toHaveBeenLastCalledWith({ open: false, ...expected });
  });
});
