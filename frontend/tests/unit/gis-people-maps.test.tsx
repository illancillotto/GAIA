import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { PeopleMaps } from "@/app/gis/amministrazione/people-maps";

const listAllApplicationUsers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ listAllApplicationUsers }));
vi.mock("@/components/gis/user-maps-checklist", () => ({
  UserMapsChecklist: ({ user }: { user: { username: string } }) => <div>Spunte di {user.username}</div>,
}));

const person = (id: number, username: string, full_name: string | null, is_active = true) => ({ id, username, full_name, email: `${username}@example.local`, is_active });

function search(value: string) {
  fireEvent.change(screen.getByRole("searchbox", { name: /A chi vuoi dare le mappe/ }), { target: { value } });
}

describe("PeopleMaps", () => {
  beforeEach(() => {
    listAllApplicationUsers.mockReset();
  });

  test("finds an active person, opens the maps and goes back", async () => {
    listAllApplicationUsers.mockResolvedValue([person(1, "mrossi", "Rossi Mario"), person(2, "lrossi", null), person(3, "vecchio.rossi", "Rossi Vecchio", false)]);
    render(<PeopleMaps token="token" />);
    await act(async () => {});
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    search("rossi");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    search("mario rossi");
    fireEvent.click(screen.getByRole("button", { name: /Rossi Mario/ }));
    expect(screen.getByText("Spunte di mrossi")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Scegli un'altra persona" }));
    search("nessuno");
    expect(screen.getByText("Nessuna persona trovata.")).toBeInTheDocument();
  });

  test("shortens long results", async () => {
    listAllApplicationUsers.mockResolvedValue(Array.from({ length: 9 }, (_, index) => person(index, `utente${index}`, null)));
    render(<PeopleMaps token="token" />);
    await act(async () => {});
    search("utente");
    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    expect(screen.getByText("Ce ne sono altre: scrivi anche il cognome.")).toBeInTheDocument();
  });

  test("handles missing sessions, failures and late answers", async () => {
    render(<PeopleMaps token={null} />).unmount();
    expect(listAllApplicationUsers).not.toHaveBeenCalled();

    listAllApplicationUsers.mockRejectedValueOnce(new Error("offline"));
    const failed = render(<PeopleMaps token="token" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Elenco delle persone non disponibile");
    failed.unmount();

    listAllApplicationUsers.mockResolvedValueOnce([]);
    render(<PeopleMaps token="token" />).unmount();
    listAllApplicationUsers.mockRejectedValueOnce(new Error("tardi"));
    render(<PeopleMaps token="token" />).unmount();
    await act(async () => {});
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
