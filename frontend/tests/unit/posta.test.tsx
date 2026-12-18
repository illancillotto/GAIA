import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import PostaMailboxesPage from "@/app/posta/caselle/page";
import PostaPage from "@/app/posta/page";
import { errorText } from "@/features/posta/api";
import { MailboxAdmin } from "@/features/posta/MailboxAdmin";
import { PostaSearch } from "@/features/posta/PostaSearch";
import { bytes, daysAgo, mailboxState, outcomeTone, receiptLabel, safeHtml } from "@/features/posta/presentation";
import type { AdminMailbox, MessageDetail, MessageRow } from "@/features/posta/types";

const session = vi.hoisted(() => ({ role: "super_admin" as string | null }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: () => ({ currentUser: session.role && { role: session.role } }) }));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ title, requiredRoles, children }: { title: string; requiredRoles?: string[]; children: React.ReactNode }) =>
    <main aria-label={title} data-roles={requiredRoles?.join()}>{children}</main>,
}));

type Call = { method: string; path: string; body: unknown };
type Answer = { status?: number; json?: unknown; blob?: Blob };
let calls: Call[];
let answers: Record<string, Answer | ((call: Call) => Answer)>;
const saved: { name: string; href: string }[] = [];

const row = (change: Partial<MessageRow> = {}): MessageRow => ({
  id: "m1", mailbox_id: "b1", direction: "in", kind: "pec", receipt_type: null, subject: "Canone 2026", sender: "Mario Rossi <mario@pec.it>",
  recipients: "ente@pec.it", sent_at: "2026-12-07T09:05:00Z", attachment_count: 1, preview: [{ text: "il ", hit: false }, { text: "canone", hit: true }],
  found_in: "istanza.pdf", outcome: null, purge_after: null, ...change,
});
const detail = (change: Partial<MessageDetail> = {}): MessageDetail => ({
  id: "m1", mailbox_id: "b1", folder_label: "INBOX", direction: "in", kind: "pec", receipt_type: null, subject: "Canone 2026", sender: "Mario", recipients: "ente@pec.it",
  copies: "", body_text: "Testo del messaggio", readable: true, size: 10, sha256: "a", sent_at: "2026-12-07T09:05:00Z", archived_at: "2026-12-07T09:10:00Z",
  deleted_at: null, delete_reason: null, purge_after: null, attachments: [], receipts: [], original_id: null, can_delete: true, ...change,
});
const box = (change: Partial<AdminMailbox> = {}): AdminMailbox => ({
  id: "b1", name: "Tributi PEC", address: "tributi@pec.it", kind: "pec", messages: 2, last_sync_at: "2026-12-07T09:00:00Z", can_delete: true, imap_host: "imaps.pec.aruba.it",
  username: "tributi@pec.it", state: "attiva", measured_messages: 1200, measured_bytes: 5_368_709_120, archived_bytes: 2048, backfill_done: true, last_error: null,
  skipped: [], skipped_total: 0, people: 1, ...change,
});
const list = (items: MessageRow[], total = items.length, page = 1) => ({ json: { items, total, page, page_size: 50 } });
const sent = (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  calls = [];
  saved.length = 0;
  session.role = "super_admin";
  answers = { "GET /caselle": { json: [box(), box({ id: "b2", name: "Tributi email", kind: "email" })] }, "GET /messaggi": list([row()]), "GET /messaggi/m1": { json: detail() } };
  localStorage.setItem("gaia.access_token", "token");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^.*?\/posta/, "");
    const call = { method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token");
    const found = answers[`${call.method} ${path}`] ?? answers[`${call.method} ${path.split("?")[0]}`] ?? { status: 204 };
    const answer = typeof found === "function" ? found(call) : found;
    const status = answer.status ?? 200;
    return { ok: status < 400, status, statusText: "", headers: new Headers({ "content-type": "application/json" }), json: async () => answer.json, blob: async () => answer.blob } as Response;
  }));
  URL.createObjectURL = vi.fn(() => "blob:file");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push({ name: this.download, href: this.href }); });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("presentation", () => {
  test("labels, sizes and states are in plain words", () => {
    expect([bytes(900), bytes(2048), bytes(5_368_709_120), bytes(2e15)]).toEqual(["900 byte", "2 KB", "5 GB", "1.862.645,1 GB"]);
    expect([receiptLabel("avvenuta-consegna"), receiptLabel(null), receiptLabel("altro")]).toEqual(["Consegnata", "Ricevuta", "Ricevuta"]);
    expect([outcomeTone("consegnata"), outcomeTone("altro")]).toEqual(["success", "neutral"]);
    expect(mailboxState(box({ backfill_done: false })).label).toBe("Copia dello storico in corso");
    expect(mailboxState(box({ state: "bloccata" })).tone).toBe("danger");
    expect(errorText("x")).toBe("Operazione non riuscita");
  });

  test("a stranger's HTML cannot open, load or submit anything", () => {
    const html = safeHtml('<base href="//x"><meta http-equiv="refresh" content="0;url=//x"><form action="//x"><b>ciao</b></form><script>x()</script><a href="https://truffa.it">clicca</a><svg><a xlink:href="//y">z</a></svg>');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("<b>ciao</b>");
    expect(html).toContain('title="https://truffa.it"');
    expect(html).not.toMatch(/<script|<base|<form|refresh|href=/);
  });
});

describe("search", () => {
  test("one box searches everything after a pause, and shows where the words are", async () => {
    render(<PostaPage />);
    const search = await screen.findByPlaceholderText(/Cerca un nome/);
    fireEvent.change(search, { target: { value: "can" } });
    fireEvent.change(search, { target: { value: "canone" } });
    await waitFor(() => expect(sent("GET", "/messaggi?q=canone&page=1")).toHaveLength(1));
    expect(sent("GET", "/messaggi?q=can&page=1")).toHaveLength(0);
    expect(await screen.findByText("canone")).toHaveProperty("tagName", "MARK");
    expect(screen.getByText(/Trovato nell'allegato istanza.pdf/)).toBeVisible();
    expect(screen.getByText("1 messaggio")).toBeVisible();
  });

  test("chips and other filters narrow the results and can be cleared", async () => {
    render(<PostaSearch isSuperAdmin={false} />);
    await screen.findByText("Canone 2026");
    const last = () => new URLSearchParams(calls.at(-1)!.path.split("?")[1]);
    fireEvent.change(screen.getByLabelText("Casella"), { target: { value: "b2" } });
    click("Arrivati");
    click("Inviati");
    click("Con allegati");
    click("Ultimi 7 giorni");
    await waitFor(() => expect(Object.fromEntries(last())).toEqual({ mailbox_id: "b2", direction: "out", with_attachments: "true", from_date: daysAgo(7), page: "1" }));
    click("Ultimi 7 giorni");
    click("Inviati");
    click("Altri filtri");
    for (const [label, value] of [["Mittente", "rossi"], ["Destinatario", "ente"], ["Oggetto", "canone"], ["Nome dell'allegato", "pdf"], ["Dal giorno", "2026-01-01"], ["Al giorno", "2026-12-31"]]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByLabelText(/Mostra anche le ricevute/));
    fireEvent.click(screen.getByLabelText(/Guarda nel cestino/));
    await waitFor(() => expect(Object.fromEntries(last())).toMatchObject({ sender: "rossi", recipient: "ente", subject: "canone", filename: "pdf", from_date: "2026-01-01", to_date: "2026-12-31", receipts: "true", trash: "true" }));
    click("Azzera");
    await waitFor(() => expect(calls.at(-1)!.path).toBe("/messaggi?page=1"));
  });

  test("every kind of message is recognisable, with pages", async () => {
    answers["GET /messaggi"] = ({ path }) => list([
      row({ id: "a", kind: "email", subject: "", direction: "out", recipients: "x@y.it", outcome: "consegnata", preview: [], found_in: null, attachment_count: 2 }),
      row({ id: "b", kind: "anomalia" }), row({ id: "c", kind: "ricevuta", receipt_type: "accettazione", purge_after: "2027-01-06T10:00:00Z", attachment_count: 0 }),
    ], 120, Number(new URLSearchParams(path.split("?")[1]).get("page")));
    render(<PostaSearch isSuperAdmin={false} />);
    for (const text of ["(senza oggetto)", "A: x@y.it", "Email", "consegnata", "2 allegati", "Anomalia PEC", "Accettata dal gestore", "Eliminato per sempre il 06/01/27", "Pagina 1 di 3"]) {
      expect(await screen.findByText(text)).toBeVisible();
    }
    click("Successivi");
    expect(await screen.findByText("Pagina 2 di 3")).toBeVisible();
    click("Precedenti");
    expect(await screen.findByText("Pagina 1 di 3")).toBeVisible();
  });

  test("empty states and refusals say what to do", async () => {
    answers["GET /messaggi"] = list([]);
    const view = render(<PostaSearch isSuperAdmin={false} />);
    expect(await screen.findByText("Nessun messaggio trovato")).toBeVisible();
    view.unmount();
    answers["GET /messaggi"] = { status: 422, json: { detail: "Ricerca non valida" } };
    const refused = render(<PostaSearch isSuperAdmin={false} />);
    expect(await screen.findByText("Ricerca non valida")).toBeVisible();
    refused.unmount();
    answers["GET /caselle"] = { json: [] };
    const none = render(<PostaSearch isSuperAdmin={false} />);
    expect(await screen.findByText(/Chiedi a un super amministratore/)).toBeVisible();
    none.unmount();
    const first = render(<PostaSearch isSuperAdmin />);
    expect(await screen.findByText(/Aggiungi la prima casella/)).toBeVisible();
    first.unmount();
    answers["GET /caselle"] = { status: 403, json: { detail: "Modulo non abilitato" } };
    session.role = null;
    render(<PostaPage />);
    expect(await screen.findByText("Modulo non abilitato")).toBeVisible();
  });

  test("exports the results or only the selected messages", async () => {
    answers["GET /caselle"] = { json: [box()] };
    answers["POST /esporta"] = { blob: new Blob(["zip"]) };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<PostaSearch isSuperAdmin={false} />);
    await screen.findByText("Canone 2026");
    expect(screen.queryByLabelText("Casella")).toBeNull();
    click("Esporta i risultati");
    await waitFor(() => expect(saved).toEqual([{ name: "posta-gaia.zip", href: "blob:file" }]));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:file");
    expect(sent("POST", "/esporta")[0].body).toEqual({ ids: [] });
    const tick = screen.getByLabelText("Seleziona Canone 2026");
    fireEvent.click(tick);
    fireEvent.click(tick);
    fireEvent.click(tick);
    answers["POST /esporta"] = { status: 422, json: { detail: "Troppi messaggi" } };
    click("Esporta 1 selezionato");
    expect(await screen.findByText("Troppi messaggi")).toBeVisible();
    expect(sent("POST", "/esporta")[1].body).toEqual({ ids: ["m1"] });
  });
});

async function open(message: Partial<MessageDetail>, isSuperAdmin = false) {
  answers["GET /messaggi/m1"] = { json: detail(message) };
  const view = render(<PostaSearch isSuperAdmin={isSuperAdmin} />);
  fireEvent.click(await screen.findByRole("button", { name: /Canone 2026/ }));
  await screen.findByText("INBOX");
  return view;
}

describe("message", () => {
  test("shows the text, and the original look only in a closed frame", async () => {
    answers["GET /messaggi/m1/html"] = { json: { html: "<b>Ciao</b>" } };
    await open({ copies: "cc@pec.it" });
    expect(screen.getByText("Testo del messaggio")).toBeVisible();
    click("Mostra con la grafica originale");
    const frame = await screen.findByTitle("Messaggio con la grafica originale");
    expect(frame).toHaveAttribute("sandbox", "");
    expect(frame.getAttribute("srcdoc")).toContain("<b>Ciao</b>");
    click("Mostra solo il testo");
    await screen.findByText("Testo del messaggio");
    answers["GET /messaggi/m1/html"] = { json: { html: "" } };
    click("Mostra con la grafica originale");
    expect(await screen.findByText(/non ha una versione grafica/)).toBeVisible();
    click("Mostra solo il testo");
    answers["GET /messaggi/m1/html"] = { status: 409, json: { detail: "Copia non disponibile" } };
    await waitFor(() => expect(screen.getByRole("button", { name: "Mostra con la grafica originale" })).toBeEnabled());
    click("Mostra con la grafica originale");
    expect(await screen.findByText("Copia non disponibile")).toBeVisible();
    click("Chiudi il messaggio");
    expect(screen.queryByLabelText("Messaggio aperto")).toBeNull();
  });

  test("a PDF opens in GAIA, everything else is downloaded", async () => {
    answers["GET /messaggi/m1/allegati/1"] = { blob: new Blob(["%PDF"], { type: "application/pdf" }) };
    answers["GET /messaggi/m1/allegati/2"] = { blob: new Blob(["x"], { type: "application/octet-stream" }) };
    answers["GET /messaggi/m1/allegati/3"] = { status: 409, json: { detail: "File alterato" } };
    await open({ attachments: ["a.pdf", "b.p7m", "c.doc"].map((filename, index) => ({ position: index + 1, filename, content_type: "x", size: 10 })) });
    click(/^a\.pdf/);
    const dialog = await screen.findByRole("dialog", { name: "a.pdf" });
    expect(await within(dialog).findByTitle("a.pdf")).toHaveAttribute("src", "blob:file");
    fireEvent.click(within(dialog).getByRole("button", { name: "Scarica" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    click(/b\.p7m/);
    await waitFor(() => expect(saved.map((file) => file.name)).toEqual(["a.pdf", "b.p7m"]));
    click(/c\.doc/);
    expect(await screen.findByText("File alterato")).toBeVisible();
  });

  test("moves between a message and its receipts", async () => {
    answers["GET /messaggi/r1"] = { json: detail({ id: "r1", kind: "ricevuta", receipt_type: "avvenuta-consegna", subject: "CONSEGNA: Canone", original_id: "m1", can_delete: false }) };
    await open({ receipts: [{ id: "r1", receipt_type: "avvenuta-consegna", subject: "CONSEGNA", sent_at: "2026-12-07T09:06:00Z" }] });
    click(/^Consegnata, 07\/12\/26/);
    expect(await screen.findByText("CONSEGNA: Canone")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Elimina da GAIA" })).toBeNull();
    click("Apri il messaggio a cui si riferisce");
    expect(await screen.findByLabelText("Ricevute PEC")).toBeVisible();
  });

  test("downloads the original, also for unreadable messages", async () => {
    answers["GET /messaggi/m1/originale"] = { blob: new Blob(["eml"]) };
    const view = await open({ kind: "anomalia", readable: false, body_text: "", subject: "Re: a/b" });
    expect(screen.getByText(/il contenuto non è leggibile/)).toBeVisible();
    expect(screen.getByText("Il messaggio non contiene testo.")).toBeVisible();
    click("Scarica l'originale (.eml)");
    await waitFor(() => expect(saved[0].name).toBe("Re_ a_b.eml"));
    view.unmount();
    await open({ subject: "" });
    click("Scarica l'originale (.eml)");
    await waitFor(() => expect(saved[1].name).toBe("messaggio.eml"));
    answers["GET /messaggi/m1/originale"] = { status: 409, json: { detail: "File mancante" } };
    click("Scarica l'originale (.eml)");
    expect(await screen.findByText("File mancante")).toBeVisible();
  });

  test("deleting explains the thirty days and needs a reason", async () => {
    await open({});
    click("Elimina da GAIA");
    expect(screen.getByText(/dopo 30 giorni viene cancellato per sempre/)).toBeVisible();
    click("Annulla");
    click("Elimina da GAIA");
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Doppione" } });
    answers["POST /messaggi/m1/elimina"] = { status: 403, json: { detail: "Non autorizzato" } };
    click("Sposta nel cestino");
    expect(await screen.findByText("Non autorizzato")).toBeVisible();
    answers["POST /messaggi/m1/elimina"] = { status: 204 };
    click("Sposta nel cestino");
    await waitFor(() => expect(screen.queryByLabelText("Messaggio aperto")).toBeNull());
    expect(sent("POST", "/messaggi/m1/elimina")[1].body).toEqual({ reason: "Doppione" });
    await waitFor(() => expect(sent("GET", "/messaggi?page=1")).toHaveLength(2));
  });

  test("the trash shows until when a message can be restored", async () => {
    await open({ deleted_at: "2026-12-07T10:00:00Z", purge_after: "2027-01-06T10:00:00Z", delete_reason: "Doppione" });
    expect(screen.getByRole("note")).toHaveTextContent("cancellato per sempre il 06/01/27. Motivo: Doppione");
    click("Ripristina dal cestino");
    await waitFor(() => expect(sent("POST", "/messaggi/m1/ripristina")).toHaveLength(1));
  });

  test("super admins see who opened it", async () => {
    answers["GET /messaggi/m1/cronologia"] = { json: [{ action: "aperto", actor_name: "Anna", detail: {}, created_at: "2026-12-07T09:00:00Z" }] };
    await open({}, true);
    click("Chi ha aperto questo messaggio");
    expect(await screen.findByText(/aperto da Anna/)).toBeVisible();
    click("Chi ha aperto questo messaggio");
    answers["GET /messaggi/m1/cronologia"] = { status: 403, json: { detail: "Solo super admin" } };
    click("Chi ha aperto questo messaggio");
    expect(await screen.findByText("Solo super admin")).toBeVisible();
  });

  test("a refused message keeps the list, and late answers are ignored", async () => {
    answers["GET /messaggi/m1"] = { status: 404, json: { detail: "Messaggio non trovato" } };
    const view = render(<PostaSearch isSuperAdmin={false} />);
    fireEvent.click(await screen.findByRole("button", { name: /Canone 2026/ }));
    expect(await screen.findByText("Messaggio non trovato")).toBeVisible();
    view.unmount();
    render(<PostaSearch isSuperAdmin={false} />).unmount();
    answers["GET /caselle"] = { status: 500, json: { detail: "x" } };
    render(<PostaSearch isSuperAdmin={false} />).unmount();
    await Promise.resolve();
  });
});

describe("mailboxes", () => {
  test("adds a mailbox with address and password only", async () => {
    answers["GET /gestione/caselle"] = { json: [] };
    answers["POST /gestione/caselle"] = { status: 422, json: { detail: "Utente o password non accettati" } };
    render(<PostaMailboxesPage />);
    expect(screen.getByRole("main")).toHaveAttribute("data-roles", "super_admin");
    expect(await screen.findByText("Nessuna casella")).toBeVisible();
    click("Aggiungi una casella");
    click("Annulla");
    click("Aggiungi una casella");
    fireEvent.click(screen.getByLabelText("PEC"));
    fireEvent.click(screen.getByLabelText("Email normale"));
    fireEvent.change(screen.getByLabelText("Nome da mostrare"), { target: { value: "Tributi" } });
    fireEvent.change(screen.getByLabelText("Indirizzo"), { target: { value: "t@ente.it" } });
    fireEvent.change(screen.getByLabelText("Password della casella"), { target: { value: "segreta" } });
    click("Verifica e aggiungi");
    expect(await screen.findByText("Utente o password non accettati")).toBeVisible();
    fireEvent.click(screen.getByLabelText("PEC"));
    fireEvent.change(screen.getByLabelText(/Server IMAP/), { target: { value: "imap.altro.it" } });
    answers["POST /gestione/caselle"] = { status: 204 };
    click("Verifica e aggiungi");
    expect(await screen.findByRole("button", { name: "Aggiungi una casella" })).toBeVisible();
    expect(sent("POST", "/gestione/caselle").map((call) => call.body)).toEqual([
      { name: "Tributi", address: "t@ente.it", password: "segreta", imap_host: "imaps.aruba.it", kind: "email" },
      { name: "Tributi", address: "t@ente.it", password: "segreta", imap_host: "imap.altro.it", kind: "pec" },
    ]);
  });

  test("each state offers only the next useful step", async () => {
    answers["GET /gestione/caselle"] = { json: [
      box({ id: "b1", name: "Uno", state: "da_confermare", last_sync_at: null, measured_bytes: null }),
      box({ id: "b2", name: "Due", kind: "email" }),
      box({ id: "b3", name: "Tre", state: "bloccata", last_error: "Password rifiutata", measured_messages: null, skipped_total: 1, skipped: [{ folder: "INBOX", reason: "Troppo grande", created_at: "x" }] }),
    ] };
    answers["POST /gestione/caselle/b3/avvia"] = { status: 409, json: { detail: "Non in attesa" } };
    render(<MailboxAdmin />);
    const card = async (name: string) => within(await screen.findByRole("article", { name }));
    expect((await card("Uno")).getByText(/La casella non viene modificata/)).toBeVisible();
    fireEvent.click((await card("Uno")).getByRole("button", { name: "Conferma e copia lo storico" }));
    fireEvent.click((await card("Due")).getByRole("button", { name: "Metti in pausa" }));
    const blocked = await card("Tre");
    expect(blocked.getByText("Password rifiutata")).toBeVisible();
    expect(blocked.getByText("INBOX: Troppo grande")).toBeInTheDocument();
    fireEvent.click(blocked.getByRole("button", { name: "Riprendi" }));
    expect(await blocked.findByText("Non in attesa")).toBeVisible();
    await waitFor(() => expect(sent("GET", "/gestione/caselle").length).toBeGreaterThan(2));
    expect([sent("POST", "/gestione/caselle/b1/avvia"), sent("POST", "/gestione/caselle/b2/pausa")].map((found) => found.length)).toEqual([1, 1]);
  });

  test("changes the password without asking the rest again", async () => {
    answers["GET /gestione/caselle"] = { json: [box()] };
    render(<MailboxAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: "Modifica" }));
    click("Annulla");
    click("Modifica");
    fireEvent.change(screen.getByLabelText(/Nuova password/), { target: { value: "nuova" } });
    click("Salva");
    await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
    expect(sent("PATCH", "/gestione/caselle/b1")[0].body).toEqual({ name: "Tributi PEC", password: "nuova", imap_host: "imaps.pec.aruba.it", username: "tributi@pec.it" });
  });

  test("chooses who reads and who may delete", async () => {
    answers["GET /gestione/caselle"] = { json: [box()] };
    answers["GET /gestione/persone"] = { json: [{ id: 1, name: "Anna" }, { id: 2, name: "Luca" }] };
    answers["GET /gestione/caselle/b1/accessi"] = { json: [{ user_id: 1, can_delete: false }, { user_id: 9, can_delete: true }] };
    render(<MailboxAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: "Persone (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Togli Utente non più attivo" }));
    fireEvent.change(screen.getByLabelText("Aggiungi una persona"), { target: { value: "2" } });
    fireEvent.click(screen.getAllByLabelText(/Può anche eliminare/)[1]);
    answers["PUT /gestione/caselle/b1/accessi"] = { status: 422, json: { detail: "Persona non attiva" } };
    click("Salva gli accessi");
    expect(await screen.findByText("Persona non attiva")).toBeVisible();
    answers["PUT /gestione/caselle/b1/accessi"] = { status: 204 };
    click("Salva gli accessi");
    await waitFor(() => expect(screen.queryByLabelText(/Persone di/)).toBeNull());
    expect(sent("PUT", "/gestione/caselle/b1/accessi")[1].body).toEqual([{ user_id: 1, can_delete: false }, { user_id: 2, can_delete: true }]);
    answers["GET /gestione/persone"] = { status: 403, json: { detail: "Solo super admin" } };
    click("Persone (1)");
    expect(await screen.findByText("Solo super admin")).toBeVisible();
  });

  test("the list refreshes by itself while copying", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    answers["GET /gestione/caselle"] = { status: 500, json: { detail: "Errore" } };
    render(<MailboxAdmin />);
    expect(await screen.findByText("Errore")).toBeVisible();
    answers["GET /gestione/caselle"] = { json: [box()] };
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await screen.findByText("Tributi PEC")).toBeVisible();
    await vi.advanceTimersByTimeAsync(60_000);
  });
});
