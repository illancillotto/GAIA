import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { UserMapsChecklist } from "@/components/gis/user-maps-checklist";
import { listGisPeopleMaps } from "@/lib/api/gis-user-maps";
import type { GisUserMap } from "@/types/gis-user-maps";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => "token" }));
vi.mock("@/lib/api", () => ({ request }));

const user = { id: 7, username: "mrossi", full_name: "Rossi Mario", is_active: true, module_gis: true };

function map(layer_id: string, title: string, extra: Partial<GisUserMap> = {}): GisUserMap {
  return { layer_id, title, group: "consorzio", visible: false, locked: false, personal_data: false, ...extra };
}

const condotte = map("c", "Condotte irrigue", { visible: true, locked: true });
const distretti = map("d", "Distretti");
const canali = map("k", "Canali");
const ruolo = map("r", "Particelle a ruolo", { personal_data: true });
const boschi = map("b", "Boschi", { group: "regione" });

function maps(items: GisUserMap[], can_receive_maps = true) {
  return { user_id: 7, can_receive_maps, items };
}

function lastChange() {
  const [url, options] = request.mock.calls.at(-1)!;
  return [url, options.method, JSON.parse(options.body)];
}

describe("UserMapsChecklist", () => {
  beforeEach(() => {
    request.mockReset();
  });

  test("shows locked maps and saves every tick at once", async () => {
    request.mockResolvedValueOnce(maps([condotte, distretti, boschi]));
    render(<UserMapsChecklist user={user} />);
    expect(screen.getByText("Caricamento mappe...")).toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: "Condotte irrigue" })).toBeDisabled();
    expect(screen.getByText("La vede già per il suo ruolo")).toBeInTheDocument();
    expect(screen.getByText("Altre mappe: Regione e Catasto ufficiale (1)")).toBeInTheDocument();

    request.mockResolvedValueOnce(maps([condotte, { ...distretti, visible: true }, boschi]));
    fireEvent.click(screen.getByRole("checkbox", { name: "Distretti" }));
    expect(await screen.findByText("Salvato: Rossi Mario ora vede «Distretti».")).toBeInTheDocument();
    expect(lastChange()).toEqual(["/gis/users/7/maps", "PUT", { grant: ["d"] }]);
    expect(screen.getByRole("checkbox", { name: "Distretti" })).toBeChecked();
    expect(screen.queryByRole("button", { name: "Dai tutte le mappe di base" })).not.toBeInTheDocument();

    request.mockResolvedValueOnce(maps([condotte, distretti]));
    fireEvent.click(screen.getByRole("checkbox", { name: "Distretti" }));
    expect(await screen.findByText("Salvato: Rossi Mario non vede più «Distretti».")).toBeInTheDocument();
    expect(lastChange()[2]).toEqual({ revoke: ["d"] });
    expect(screen.queryByText(/Altre mappe/)).not.toBeInTheDocument();
  });

  test("gives the base maps in one step without personal data", async () => {
    request.mockResolvedValue(maps([distretti, canali, ruolo, boschi]));
    render(<UserMapsChecklist user={user} />);
    fireEvent.click(await screen.findByRole("button", { name: "Dai tutte le mappe di base" }));
    expect(await screen.findByText("Salvato: Rossi Mario ora vede tutte le mappe di base.")).toBeInTheDocument();
    expect(lastChange()[2]).toEqual({ grant: ["d", "k"] });
  });

  test("asks before showing names and tax codes", async () => {
    request.mockResolvedValue(maps([ruolo]));
    render(<UserMapsChecklist user={user} />);
    const box = await screen.findByRole("checkbox", { name: "Particelle a ruolo" });
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect(screen.queryByText(/Vuoi darla a Rossi Mario/)).not.toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);

    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Sì, dai la mappa" }));
    await waitFor(() => expect(lastChange()[2]).toEqual({ grant: ["r"] }));
  });

  test("explains that the GIS module is needed first", async () => {
    request.mockResolvedValue(maps([distretti], false));
    render(<UserMapsChecklist user={{ ...user, full_name: null, module_gis: false }} />);
    expect(await screen.findByRole("link", { name: "scheda utente" })).toHaveAttribute("href", "/gaia/users?userId=7");
    expect(screen.getByRole("checkbox", { name: "Distretti" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Dai tutte le mappe di base" })).toBeDisabled();
    expect(screen.getByRole("heading", { name: "Quali mappe può vedere mrossi?" })).toBeInTheDocument();
  });

  test("reports loading and saving failures", async () => {
    request.mockRejectedValueOnce("offline");
    const failed = render(<UserMapsChecklist user={user} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Operazione non riuscita. Riprova.");
    failed.unmount();

    request.mockResolvedValueOnce(maps([distretti])).mockRejectedValueOnce(new Error("Mappa non trovata."));
    render(<UserMapsChecklist user={user} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Distretti" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Mappa non trovata.");
    expect(screen.getByRole("checkbox", { name: "Distretti" })).not.toBeChecked();
  });

  test("ignores answers for a person no longer selected", async () => {
    let resolveOld!: (value: unknown) => void;
    let rejectOld!: (reason: Error) => void;
    request
      .mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; }))
      .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectOld = reject; }))
      .mockResolvedValueOnce(maps([canali]));
    const view = render(<UserMapsChecklist user={user} />);
    view.rerender(<UserMapsChecklist user={{ ...user, id: 8 }} />);
    view.rerender(<UserMapsChecklist user={{ ...user, id: 9 }} />);
    await act(async () => {
      resolveOld(maps([distretti]));
      rejectOld(new Error("vecchio errore"));
    });
    expect(await screen.findByRole("checkbox", { name: "Canali" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Distretti" })).not.toBeInTheDocument();
    expect(screen.queryByText("vecchio errore")).not.toBeInTheDocument();
  });
});

test("reads how many maps each person sees", async () => {
  request.mockReset();
  request.mockResolvedValueOnce({ map_count: 3, items: [] });
  await expect(listGisPeopleMaps("token")).resolves.toEqual({ map_count: 3, items: [] });
  expect(request).toHaveBeenCalledWith("/gis/users/maps", { headers: { Authorization: "Bearer token" } });
});
