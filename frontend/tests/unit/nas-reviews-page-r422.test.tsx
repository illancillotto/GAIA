import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import ReviewsPage from "@/app/nas-control/reviews/page";

const mockGetStoredAccessToken = vi.fn();
const mockGetReviews = vi.fn();
const mockUseDomainData = vi.fn();
const protectedPageProps = vi.fn();

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    ...props
  }: {
    children: ReactNode;
    title: string;
    description: string;
    breadcrumb: string;
  }) => {
    protectedPageProps(props);
    return <>{children}</>;
  },
}));

vi.mock("@/hooks/use-domain-data", () => ({
  useDomainData: () => mockUseDomainData(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  getReviews: (...args: unknown[]) => mockGetReviews(...args),
}));

const review = (
  id: number,
  decision: string,
  nasUserId: number,
  shareId: number,
  note: string | null,
  snapshotId: number | null = 4,
) => ({
  id,
  snapshot_id: snapshotId,
  nas_user_id: nasUserId,
  share_id: shareId,
  reviewer_user_id: 9,
  decision,
  note,
});

const reviews = [
  review(1, "approved", 1, 10, "Confermata da ufficio"),
  review(2, "pending", 2, 20, null, null),
  review(3, "revoked", 99, 77, "Accesso eccessivo"),
  review(4, "escalated", 1, 20, null),
  review(5, "pending", 1, 10, "Verifica EmailSaver"),
  review(6, "approved", 2, 77, null),
];

const domain = {
  users: [
    { id: 1, username: "mrossi" },
    { id: 2, username: "lbianchi" },
  ],
  shares: [
    { id: 10, name: "EmailSaver" },
    { id: 20, name: "Contabilita" },
  ],
  error: null as string | null,
};

function shareHrefs() {
  return screen.getAllByRole("link", { name: "Apri cartella" }).map((link) => link.getAttribute("href"));
}

function userHrefs() {
  return screen.getAllByRole("link", { name: "Apri utente" }).map((link) => link.getAttribute("href"));
}

function statusButton(label: string) {
  return screen.getAllByRole("button").find((button) => button.textContent?.startsWith(label)) as HTMLElement;
}

async function renderLoaded() {
  mockGetReviews.mockResolvedValue(reviews);
  const view = render(<ReviewsPage />);
  await screen.findByText("Mostrate 6 review su 6. Ordinamento: in attesa prima, poi più recenti.");
  return view;
}

describe("ReviewsPage characterization (R422)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetStoredAccessToken.mockReturnValue("token-1");
    mockUseDomainData.mockReturnValue(domain);
  });

  test("without a token it skips the API and renders the empty state with zeroed metrics", () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    mockUseDomainData.mockReturnValue({ users: [], shares: [], error: null });

    render(<ReviewsPage />);

    expect(mockGetReviews).not.toHaveBeenCalled();
    expect(protectedPageProps).toHaveBeenCalledWith({
      title: "Review NAS",
      description: "Coda di validazione per utenti e cartelle NAS con stato decisionale e note operative.",
      breadcrumb: "Validazione",
    });
    expect(screen.getByText("0% completata")).toBeInTheDocument();
    expect(screen.getByText("0 su 0 già valutate")).toBeInTheDocument();
    expect(screen.getByText("Nessuna review trovata")).toBeInTheDocument();
    expect(screen.getByText("Nessuna review corrisponde ai filtri selezionati.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Azzera filtri" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Errore/)).not.toBeInTheDocument();
  });

  test("renders sorted cards with labels, fallbacks, badges, metrics and links", async () => {
    const { container } = await renderLoaded();

    expect(mockGetReviews).toHaveBeenCalledTimes(1);
    expect(mockGetReviews).toHaveBeenCalledWith("token-1");
    expect(shareHrefs()).toEqual(["/shares/10", "/shares/20", "/shares/77", "/shares/10", "/shares/77", "/shares/20"]);
    expect(userHrefs()).toEqual(["/users/1", "/users/2", "/users/2", "/users/1", "/users/99", "/users/1"]);

    expect(screen.getByText("50% completata")).toBeInTheDocument();
    expect(screen.getByText("3 su 6 già valutate")).toBeInTheDocument();
    expect(statusButton("Tutte")).toHaveTextContent("Tutte6");
    expect(statusButton("In attesa")).toHaveTextContent("In attesa2");
    expect(statusButton("Approvate")).toHaveTextContent("Approvate2");
    expect(statusButton("Revocate")).toHaveTextContent("Revocate1");
    expect(statusButton("Tutte").className).toContain("border-[#1D4E35] bg-[#EAF3E8] text-[#1D4E35]");
    expect(statusButton("Revocate").className).toContain("border-gray-200 bg-white text-gray-600");

    const cards = Array.from(container.querySelectorAll("div.space-y-4 > article"));
    expect(cards.map((card) => card.textContent)).toEqual([
      "Mmrossi→EmailSaverSnapshot #4 · Reviewer #9In attesaApri utenteApri cartellaNoteVerifica EmailSaver",
      "Llbianchi→ContabilitaSnapshot #— · Reviewer #9In attesaApri utenteApri cartellaNoteNessuna nota registrata.",
      "Llbianchi→77Snapshot #4 · Reviewer #9ApprovataApri utenteApri cartellaNoteNessuna nota registrata.",
      "Mmrossi→EmailSaverSnapshot #4 · Reviewer #9ApprovataApri utenteApri cartellaNoteConfermata da ufficio",
      "999→77Snapshot #4 · Reviewer #9RevocataApri utenteApri cartellaNoteAccesso eccessivo",
      "Mmrossi→ContabilitaSnapshot #4 · Reviewer #9escalatedApri utenteApri cartellaNoteNessuna nota registrata.",
    ]);
    const badges = cards.map((card) => card.querySelector("span.rounded-full")?.className ?? "");
    expect(badges[0]).not.toEqual(badges[2]);
    expect(badges[2]).not.toEqual(badges[4]);
    expect(badges[5]).not.toEqual(badges[0]);
    expect(screen.queryByText(/Errore/)).not.toBeInTheDocument();
  });

  test("ranks unknown decisions after known ones, newest first among equals", async () => {
    mockGetReviews.mockResolvedValue([
      review(7, "escalated", 1, 10, null),
      review(8, "archived", 2, 20, null),
      review(9, "revoked", 1, 77, null),
    ]);
    render(<ReviewsPage />);
    await screen.findByText("Mostrate 3 review su 3. Ordinamento: in attesa prima, poi più recenti.");

    expect(shareHrefs()).toEqual(["/shares/77", "/shares/20", "/shares/10"]);
    expect(screen.getByText("archived")).toBeInTheDocument();
  });

  test("filters by decision and resets filters", async () => {
    await renderLoaded();

    fireEvent.click(statusButton("Revocate"));
    expect(shareHrefs()).toEqual(["/shares/77"]);
    expect(statusButton("Revocate").className).toContain("bg-[#EAF3E8]");
    expect(screen.getByText("Mostrate 1 review su 6. Ordinamento: in attesa prima, poi più recenti.")).toBeInTheDocument();

    fireEvent.click(statusButton("In attesa"));
    expect(userHrefs()).toEqual(["/users/1", "/users/2"]);

    fireEvent.click(screen.getByRole("button", { name: "Azzera filtri" }));
    expect(shareHrefs()).toHaveLength(6);
    expect(screen.queryByRole("button", { name: "Azzera filtri" })).not.toBeInTheDocument();
  });

  test("searches on user, share, fallback ids, decision and note", async () => {
    await renderLoaded();
    const input = screen.getByPlaceholderText("Es. AlessandroPorcu, EmailSaver, approvata");

    const search = async (value: string, expected: string[]) => {
      fireEvent.change(input, { target: { value } });
      await waitFor(() => expect(userHrefs()).toEqual(expected));
    };

    await search("  LBIANCHI ", ["/users/2", "/users/2"]);
    expect(screen.getByRole("button", { name: "Azzera filtri" })).toBeInTheDocument();
    await search("contab", ["/users/2", "/users/1"]);
    await search("99", ["/users/99"]);
    await search("77", ["/users/2", "/users/99"]);
    await search("escal", ["/users/1"]);
    await search("eccessivo", ["/users/99"]);
    await search("   ", ["/users/1", "/users/2", "/users/2", "/users/1", "/users/99", "/users/1"]);
    expect(screen.queryByRole("button", { name: "Azzera filtri" })).not.toBeInTheDocument();

    fireEvent.click(statusButton("Approvate"));
    await search("emailsaver", ["/users/1"]);

    fireEvent.change(input, { target: { value: "nessuno" } });
    await screen.findByText("Nessuna review trovata");
    expect(screen.getByText("Mostrate 0 review su 6. Ordinamento: in attesa prima, poi più recenti.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Azzera filtri" }));
    expect(input).toHaveValue("");
    await waitFor(() => expect(shareHrefs()).toHaveLength(6));
  });

  test("shows the API error message or the default for non-Error rejections", async () => {
    mockGetReviews.mockRejectedValueOnce(new Error("Backend down"));
    const { unmount } = render(<ReviewsPage />);
    expect(await screen.findByText("Backend down")).toHaveClass("text-sm", "text-red-600");
    unmount();

    mockGetReviews.mockRejectedValueOnce("boom");
    render(<ReviewsPage />);
    expect(await screen.findByText("Errore caricamento review")).toBeInTheDocument();
  });

  test("shows the API error before the domain error, and the domain error alone otherwise", async () => {
    mockUseDomainData.mockReturnValue({ ...domain, error: "Dominio non disponibile" });
    mockGetReviews.mockRejectedValueOnce(new Error("Backend down"));
    const { unmount } = render(<ReviewsPage />);
    expect(await screen.findByText("Backend down")).toBeInTheDocument();
    expect(screen.queryByText("Dominio non disponibile")).not.toBeInTheDocument();
    unmount();

    mockGetReviews.mockResolvedValueOnce([]);
    render(<ReviewsPage />);
    expect(await screen.findByText("Dominio non disponibile")).toHaveClass("text-red-600");
  });
});
