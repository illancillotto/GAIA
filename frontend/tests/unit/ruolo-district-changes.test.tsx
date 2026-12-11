import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CambiDistrettoPage from "@/app/ruolo/crea-avviso/distretti/page";
import { changeLabel, changeSpan, query } from "@/components/ruolo/crea-avviso/district-changes";

const api = vi.hoisted(() => ({ readCreaAvviso: vi.fn(), sendCreaAvviso: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ruolo-crea-avviso-api", () => api);
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: session }));
vi.mock("@/components/ruolo/module-page", () => ({ RuoloModulePage: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

const BASE = "/eccezioni-distretto";
const GROUP = { comune: "Baratili San Pietro", distretto_da: "08", distretto_a: "35", stato: "da_confermare", particelle: 2, dal_anno: 2019 };
const CHANGE = {
  id: "c1", cat_particella_id: "p1", comune: "Baratili San Pietro", foglio: "7", particella: "955", subalterno: null, distretto_gaia: "35",
  distretto_da: "08", distretto_a: "35", anno_da: 2018, anno_a: 2019, origine: "ruolo", stato: "da_confermare", motivo: null, deciso_da: null, deciso_il: null,
};
const DONE = { ...CHANGE, id: "c2", particella: "956", subalterno: "1", stato: "confermata", motivo: "Linea dal 35", deciso_da: 1, deciso_il: "2026-12-12T09:00:00Z" };
const GAIA = { ...CHANGE, id: "c3", comune: null, distretto_da: "14", distretto_a: "13", anno_a: null, origine: "catasto", stato: "scartata", distretto_gaia: null };

let reads: Record<string, unknown>;

function grant(...keys: string[]) {
  session.mockReturnValue({ status: "ready", token: "token", grantedSectionKeys: keys.map((key) => `ruolo.tributi.${key}`) });
}

beforeEach(() => {
  grant("view", "manage_status");
  reads = {
    [`${BASE}/gruppi?stato=da_confermare`]: [GROUP, { ...GROUP, comune: null, distretto_da: "14", distretto_a: "13", dal_anno: null, particelle: 1 }],
    [`${BASE}?stato=da_confermare&limit=100&offset=0`]: { total: 3, items: [CHANGE, DONE, GAIA] },
    [`${BASE}?stato=da_confermare&comune=Baratili+San+Pietro&da=08&a=35&limit=100&offset=0`]: { total: 1, items: [CHANGE] },
    [`${BASE}/gruppi`]: [],
    [`${BASE}?limit=100&offset=0`]: { total: 250, items: [CHANGE] },
    [`${BASE}?limit=100&offset=100`]: { total: 250, items: [DONE] },
  };
  api.readCreaAvviso.mockImplementation((_token: string, path: string) => {
    const value = reads[path];
    return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  });
  api.sendCreaAvviso.mockImplementation((_token: string, _method: string, path: string) =>
    Promise.resolve(path.endsWith("/aggiorna") ? { nuove: 3, aggiornate: 1, rimosse: 0, da_confermare: 3 } : { decise: 2 }));
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("helpers", () => {
  it("labels a change and builds the query string", () => {
    expect(changeLabel({ distretto_da: "08", distretto_a: "35", anno_a: 2019 })).toBe("08 → 35 dal 2019");
    expect(changeLabel({ distretto_da: "14", distretto_a: "13", anno_a: null })).toBe("14 → 13 in GAIA");
    expect(changeSpan({ distretto_da: "14", distretto_a: "13", anno_da: 2021, anno_a: null })).toBe("14 fino al 2021, 13 in GAIA oggi");
    expect(query({ stato: "", comune: null, limit: 1 })).toBe("?limit=1");
    expect(query({ stato: null })).toBe("");
  });
});

describe("cambi di distretto", () => {
  it("waits for the session and refuses users without the section", () => {
    session.mockReturnValue({ status: "loading", token: null, grantedSectionKeys: [] });
    const { unmount } = render(<CambiDistrettoPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Verifica accesso");
    unmount();
    grant("other");
    render(<CambiDistrettoPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("Accesso non autorizzato");
  });

  it("lists groups and changes, then decides a block and a parcel once a reason is given", async () => {
    render(<CambiDistrettoPage />);
    expect(await screen.findByText("08 → 35 dal 2019")).toBeInTheDocument();
    expect(screen.getByText("14 → 13 in GAIA")).toBeInTheDocument();
    expect(await screen.findAllByText("08 fino al 2018, 35 dal 2019")).toHaveLength(2);
    expect(screen.getByText("12/12/2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Conferma Baratili/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Motivo della decisione/), { target: { value: "Linea d'acqua dal 35" } });
    fireEvent.click(screen.getByRole("button", { name: "Conferma Baratili San Pietro 08 → 35" }));
    expect(await screen.findByText("Confermati 2 cambi.")).toBeInTheDocument();
    expect(api.sendCreaAvviso).toHaveBeenCalledWith("token", "POST", `${BASE}/decisioni`, {
      stato: "confermata", gruppo: { comune: "Baratili San Pietro", distretto_da: "08", distretto_a: "35" }, motivo: "Linea d'acqua dal 35",
    });
    expect(screen.queryByRole("button", { name: "Conferma Comune n.d. 14 → 13" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Scarta Baratili San Pietro 08 → 35" }));
    expect(await screen.findByText("Scartati 2 cambi.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Scarta Baratili San Pietro fg. 7 part. 956 sub 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma Comune n.d. fg. 7 part. 955" }));
    await waitFor(() => expect(api.sendCreaAvviso).toHaveBeenCalledTimes(4));
    expect(api.sendCreaAvviso).toHaveBeenLastCalledWith("token", "POST", `${BASE}/decisioni`, { stato: "confermata", ids: ["c3"], motivo: "Linea d'acqua dal 35" });
  });

  it("filters by group, pages through every status and rereads the ruoli", async () => {
    render(<CambiDistrettoPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Particelle Baratili San Pietro 08 → 35" }));
    expect(await screen.findByRole("heading", { name: "Particelle di Baratili San Pietro, 08 → 35" })).toBeInTheDocument();
    expect(await screen.findByText("1 cambi.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Particelle Comune n.d. 14 → 13" }));
    expect(await screen.findByRole("heading", { name: "Particelle di comune n.d., 14 → 13" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tutte le particelle" }));

    fireEvent.change(screen.getByLabelText(/Stato/), { target: { value: "" } });
    expect(await screen.findByText("Nessun cambio di distretto.")).toBeInTheDocument();
    expect(await screen.findByText("250 cambi, dal 1 al 100.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Precedenti" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Successivi" }));
    expect(await screen.findByText("250 cambi, dal 101 al 200.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Precedenti" }));
    expect(await screen.findByText("250 cambi, dal 1 al 100.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rileggi i ruoli" }));
    expect(await screen.findByText("Ruoli riletti: 3 nuovi cambi, 1 aggiornati, 0 rimossi. Da confermare: 3.")).toBeInTheDocument();
  });

  it("shows errors and hides the actions from readers", async () => {
    grant("view");
    reads[`${BASE}/gruppi?stato=da_confermare`] = new Error("Servizio non disponibile");
    render(<CambiDistrettoPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Servizio non disponibile");
    expect(screen.queryByRole("button", { name: "Rileggi i ruoli" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Motivo della decisione/)).not.toBeInTheDocument();
  });

  it("reports a failed decision", async () => {
    api.sendCreaAvviso.mockRejectedValueOnce(new Error("Nessun cambio di distretto da decidere."));
    render(<CambiDistrettoPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Rileggi i ruoli" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nessun cambio di distretto da decidere.");
  });
});
