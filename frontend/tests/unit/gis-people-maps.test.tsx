import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { PeopleMaps } from "@/app/gis/amministrazione/people-maps";

const listGisPeopleMaps = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/gis-user-maps", () => ({ listGisPeopleMaps }));
vi.mock("@/components/gis/user-maps-checklist", () => ({
  UserMapsChecklist: ({ user, onSaved }: { user: { id: number; username: string; module_gis: boolean }; onSaved: () => void }) => (
    <button type="button" onClick={onSaved}>Spunte di {user.username} {String(user.module_gis)}</button>
  ),
}));

const person = (user_id: number, name: string, visible_count: number, options = {}) => ({ user_id, name, visible_count, can_receive_maps: true, sees_all: false, ...options });
const people = [
  person(1, "Bianchi Anna", 1),
  person(2, "Capo Settore", 49, { sees_all: true }),
  person(3, "Rossi Mario", 3),
  person(4, "Rossi Vera", 0),
  person(5, "Verdi Luca", 2, { can_receive_maps: false }),
];

describe("PeopleMaps", () => {
  beforeEach(() => listGisPeopleMaps.mockReset());

  test("shows at once who sees the maps and who does not", async () => {
    listGisPeopleMaps.mockResolvedValue({ map_count: 49, items: people });
    render(<PeopleMaps token="token" />);
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento persone...");
    await act(async () => {});
    const seeing = within(screen.getByRole("list", { name: "Vedono le mappe" })).getAllByRole("button");
    expect(seeing.map((item) => item.textContent)).toEqual(["Bianchi Anna1 mappa", "Capo SettoreTutte", "Rossi Mario3 mappe"]);
    const without = within(screen.getByRole("list", { name: "Non vedono nessuna mappa" })).getAllByRole("button");
    expect(without.map((item) => item.textContent)).toEqual(["Rossi VeraNessuna", "Verdi LucaNessuna"]);
    expect(screen.getByText(/Scegli una persona dall'elenco/)).toBeInTheDocument();
  });

  test("searches, opens a person, refreshes the counts and goes back", async () => {
    listGisPeopleMaps.mockResolvedValue({ map_count: 49, items: people });
    render(<PeopleMaps token="token" />);
    await act(async () => {});
    const search = screen.getByRole("searchbox", { name: "Cerca una persona" });
    fireEvent.change(search, { target: { value: "nessuno" } });
    expect(screen.getByText("Nessuna persona trovata.")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "mario rossi" } });
    fireEvent.click(screen.getByRole("button", { name: /Rossi Mario/ }));
    expect(screen.getByRole("button", { name: /Rossi Mario3/ })).toHaveAttribute("aria-pressed", "true");

    listGisPeopleMaps.mockResolvedValue({ map_count: 49, items: [person(3, "Rossi Mario", 4)] });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Spunte di Rossi Mario true" })));
    expect(screen.getByText("4 mappe")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Torna alle persone" }));
    expect(screen.getByText(/Scegli una persona dall'elenco/)).toBeInTheDocument();
  });

  test("explains why administrators have nothing to choose", async () => {
    listGisPeopleMaps.mockResolvedValue({ map_count: 49, items: people });
    render(<PeopleMaps token="token" />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: /Capo Settore/ }));
    expect(screen.getByText("Capo Settore vede tutte le mappe")).toBeInTheDocument();
    expect(screen.queryByText(/Spunte di/)).not.toBeInTheDocument();
  });

  test("handles missing sessions, failures and late answers", async () => {
    render(<PeopleMaps token={null} />).unmount();
    expect(listGisPeopleMaps).not.toHaveBeenCalled();
    listGisPeopleMaps.mockRejectedValueOnce(new Error("offline"));
    const failed = render(<PeopleMaps token="token" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Elenco delle persone non disponibile");
    failed.unmount();

    listGisPeopleMaps.mockResolvedValueOnce({ map_count: 0, items: [] });
    render(<PeopleMaps token="token" />).unmount();
    listGisPeopleMaps.mockRejectedValueOnce(new Error("tardi"));
    render(<PeopleMaps token="token" />).unmount();
    await act(async () => {});
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
