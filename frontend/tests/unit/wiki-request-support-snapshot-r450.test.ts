import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { captureWikiRequestArtifacts } from "@/features/wiki/request-support-snapshot";

const moduleKeyOverride = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("@/features/wiki/request-support-payload", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/wiki/request-support-payload")>();
  return {
    ...actual,
    inferModuleKeyFromPath: (pathname: string) => moduleKeyOverride.value ?? actual.inferModuleKeyFromPath(pathname),
  };
});

type Snapshot = Record<string, unknown>;

const createdBlobs: Blob[] = [];
let imageOutcome: "load" | "error" = "load";
let toBlobResult: Blob | null = new Blob(["jpeg"], { type: "image/jpeg" });
const ctx = { scale: vi.fn(), drawImage: vi.fn() };

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_value: string) {
    queueMicrotask(() => (imageOutcome === "load" ? this.onload?.() : this.onerror?.()));
  }
}

function setRect(): void {
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: HTMLElement) {
      const width = Number(this.dataset.w ?? 120);
      const height = Number(this.dataset.h ?? 24);
      return { width, height, top: 0, left: 0, bottom: height, right: width, x: 0, y: 0, toJSON: () => ({}) };
    },
  });
}

function enableCanvas(): void {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: vi.fn(() => ctx) });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
    configurable: true,
    value(callback: (blob: Blob | null) => void) {
      callback(toBlobResult);
    },
  });
}

async function screenshotMarkup(): Promise<string> {
  const svgBlob = createdBlobs.at(-1);
  expect(svgBlob).toBeDefined();
  return (svgBlob as Blob).text();
}

describe("wiki request support snapshot capture (R450)", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    document.title = "";
    createdBlobs.length = 0;
    imageOutcome = "load";
    toBlobResult = new Blob(["jpeg"], { type: "image/jpeg" });
    ctx.scale.mockClear();
    ctx.drawImage.mockClear();
    setRect();
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: vi.fn(() => null) });
    vi.stubGlobal("Image", FakeImage);
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn((blob: Blob) => {
        createdBlobs.push(blob);
        return "blob:r450";
      }),
    });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    window.history.replaceState({}, "", "/");
    moduleKeyOverride.value = undefined;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test("operazioni snapshot sanitizes query, form, tabs and definition values", async () => {
    const longTab = "ab ".repeat(30);
    window.history.replaceState(
      {},
      "",
      "/operazioni/pratiche/123?status=open&empty=&codice_fiscale=RSSMRA80A01H501U&pec=a@b.it&context=miniapp#frag",
    );
    document.title = "Pratica mario.rossi@example.com";
    document.body.innerHTML = `
      <nav aria-label="breadcrumb"><a>Home</a><a> </a><a>Pratiche 333-1234567</a></nav>
      <h1>Pratica operativa</h1>
      <div role="tab" aria-selected="true">Dettaglio</div>
      <button aria-pressed="true">${longTab}</button>
      <span data-state="active"> </span>
      <dl>
        <dt>Numero pratica</dt><dd>CASE-123</dd>
        <dt>Stato:</dt><dd>In lavorazione</dd>
        <dt></dt>
      </dl>
      <dl><dt>Assegnata a</dt><dd> </dd></dl>
      <p><span>Categoria:</span> Verifica</p>
      <section><div><label>Gravità</label></div></section>
      <input name="search" value="ricerca pratica" />
      <input name="codice_fiscale_operatore" value="RSSMRA80A01H501U" />
      <input name="user_password" value="x" />
      <input type="hidden" name="h" value="x" />
      <input type="password" name="pw_field" value="x" />
      <input type="file" name="upload" />
      <input type="checkbox" id="flag" checked />
      <input aria-label="Telefono" value="3331234567" />
      <input name="hidden_display" style="display:none" value="x" />
      <input name="hidden_visibility" style="visibility:hidden" value="x" />
      <input name="zero_w" data-w="0" value="x" />
      <input name="zero_h" data-h="0" value="x" />
      <textarea name="notes">note 12345678901 libere</textarea>
      <select name="choice"><option value="a">A</option><option value="b" selected>B</option></select>
    `;

    const artifacts = await captureWikiRequestArtifacts();
    expect(artifacts).toEqual({ uiSnapshot: expect.any(Object) });
    const snapshot = artifacts.uiSnapshot as Snapshot;

    expect(snapshot.page_title).toBe("Pratica [redacted]");
    expect(snapshot.heading).toBe("Pratica operativa");
    expect(snapshot.breadcrumb).toEqual(["Home", "Pratiche [redacted]"]);
    expect(snapshot.location).toEqual({
      href: "http://localhost:3000/operazioni/pratiche/123?status=open&pec=%5Bredacted%5D&context=miniapp#frag",
      pathname: "/operazioni/pratiche/123",
      search: "?status=open&pec=%5Bredacted%5D&context=miniapp",
      hash: "#frag",
    });
    expect(snapshot.selected_text).toBeNull();
    expect(snapshot.active_tabs).toEqual(["Dettaglio", `${longTab.slice(0, 59)}…`]);
    expect(snapshot.query_params).toEqual({ status: "open", pec: "[redacted]", context: "miniapp" });
    expect(snapshot.form_state).toEqual([
      { tag: "input", type: "text", name: "search", id: null, value: "ricerca pratica", checked: false },
      { tag: "input", type: "text", name: "codice_fiscale_operatore", id: null, value: "[redacted]", checked: false },
      { tag: "input", type: "checkbox", name: null, id: "flag", value: "on", checked: true },
      { tag: "input", type: "text", name: null, id: null, value: "[redacted]", checked: false },
      { tag: "textarea", type: "textarea", name: "notes", id: null, value: "note [redacted] libere", checked: undefined },
      { tag: "select", type: "select", name: "choice", id: null, value: "b", checked: undefined },
    ]);
    expect(snapshot.module_snapshot).toEqual({
      module: "operazioni",
      route_type: "pratiche",
      route_key: "operazioni/pratiche/123",
      entity_id: "123",
      context: "miniapp",
      filters: { status: "open", context: "miniapp" },
      active_tabs: ["Dettaglio", `${longTab.slice(0, 59)}…`],
      entity: {
        title: "Pratica operativa",
        case_number: "CASE-123",
        status: "In lavorazione",
        category: "Verifica",
        severity: null,
        assigned_to: null,
        source_report: null,
      },
    });
  });

  test("operazioni dashboard defaults and selected text", async () => {
    window.history.replaceState({}, "", "/operazioni");
    document.body.innerHTML = `<p id="sel">testo selezionato</p>`;
    const range = document.createRange();
    range.selectNodeContents(document.getElementById("sel") as HTMLElement);
    window.getSelection()?.addRange(range);
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 0 });

    const snapshot = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    window.getSelection()?.removeAllRanges();
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });

    expect(snapshot.selected_text).toBe("testo selezionato");
    expect(snapshot.heading).toBeNull();
    expect(snapshot.page_title).toBe("");
    expect((snapshot.viewport as Snapshot).device_pixel_ratio).toBe(1);
    expect((snapshot.location as Snapshot).search).toBe("");
    expect(snapshot.module_snapshot).toMatchObject({
      route_type: "dashboard",
      route_key: "operazioni",
      entity_id: null,
      context: null,
      entity: { title: null },
    });
    const second = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect((second.viewport as Snapshot).device_pixel_ratio).toBe(2);
  });

  test("operazioni route key falls back when the path has no segments", async () => {
    moduleKeyOverride.value = "operazioni";
    const snapshot = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(snapshot.module_snapshot).toMatchObject({ module: "operazioni", route_type: "dashboard", route_key: "operazioni" });
  });

  test("catasto snapshot collects definition values and visible badges", async () => {
    window.history.replaceState({}, "", "/catasto/particelle/42?anno=2026&tab=mappa&other=1");
    document.body.innerHTML = `
      <h1>Particella</h1>
      <dt>Comune</dt><dd>Oristano</dd>
      <dt>Foglio</dt><dd>12</dd>
      <span class="badge">Attiva</span>
      <span class="pill"> </span>
      <span class="badge" style="display:none">Nascosta</span>
      <span class="pill">${"ab ".repeat(70)}</span>
    `;

    const snapshot = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(snapshot.module_snapshot).toEqual({
      module: "catasto",
      route_type: "particelle",
      entity_id: "42",
      filters: { anno: "2026", tab: "mappa" },
      active_tabs: [],
      entity: {
        title: "Particella",
        comune: "Oristano",
        foglio: "12",
        particella: null,
        subalterno: null,
        distretto: null,
        campaign_year: "2026",
        badges: ["Attiva", `${"ab ".repeat(70).trim().slice(0, 179)}…`],
      },
    });
  });

  test("catasto dashboard and rete snapshots use defaults", async () => {
    window.history.replaceState({}, "", "/catasto");
    const catasto = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(catasto.module_snapshot).toMatchObject({ route_type: "dashboard", entity_id: null, entity: { title: null } });

    window.history.replaceState({}, "", "/network/devices/7?view=grid&mail=x");
    document.body.innerHTML = `<h1>Device</h1><dt>IP</dt><dd>10.0.0.1</dd><span class="badge">Online</span>`;
    const rete = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(rete.module_snapshot).toEqual({
      module: "rete",
      route_type: "devices",
      entity_id: "7",
      filters: { view: "grid" },
      active_tabs: [],
      entity: {
        title: "Device",
        ip_address: "10.0.0.1",
        mac_address: null,
        vendor: null,
        model_name: null,
        device_type: null,
        assigned_user: null,
        lifecycle_state: null,
        badges: ["Online"],
      },
    });

    window.history.replaceState({}, "", "/network");
    document.body.innerHTML = "";
    const reteDashboard = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(reteDashboard.module_snapshot).toMatchObject({ route_type: "dashboard", entity_id: null, entity: { title: null } });
  });

  test("utenze snapshot resolves entity id per route type", async () => {
    window.history.replaceState({}, "", "/utenze/abc-123?tab=scheda");
    document.body.innerHTML = `
      <h1>Dettaglio utenza</h1>
      <dt>Ragione sociale</dt><dd>ACME</dd>
      <dt>Percorso NAS</dt><dd>/volume1/archivio</dd>
    `;
    const detail = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(detail.module_snapshot).toEqual({
      module: "utenze",
      route_type: "abc-123",
      entity_id: "abc-123",
      filters: { tab: "scheda" },
      active_tabs: [],
      entity: {
        title: "Dettaglio utenza",
        subject_label: "ACME",
        subject_type: null,
        status: null,
        nas_path_present: true,
        documents_count: null,
        audit_log_count: null,
        sensitive_fields_omitted: true,
      },
    });

    for (const [path, entityId] of [
      ["/utenze/page/9", "9"],
      ["/utenze/subjects", null],
      ["/utenze/import/5", "5"],
    ] as const) {
      window.history.replaceState({}, "", path);
      document.body.innerHTML = `<h2>Mario Rossi</h2>`;
      const snapshot = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
      expect(snapshot.module_snapshot).toMatchObject({
        entity_id: entityId,
        entity: { title: null, subject_label: "Mario Rossi", nas_path_present: false },
      });
    }

    window.history.replaceState({}, "", "/utenze");
    document.body.innerHTML = "";
    const dashboard = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(dashboard.module_snapshot).toMatchObject({ route_type: "dashboard", entity_id: "dashboard", entity: { subject_label: null } });
  });

  test("generic module, unknown route and query param limits", async () => {
    const params = Array.from({ length: 14 }, (_, index) => `k${index}=v${index}`).join("&");
    window.history.replaceState({}, "", `/wiki/articoli?${params}&cellulare=3331234567`);
    const generic = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    const filters = (generic.module_snapshot as Snapshot).filters as Record<string, string>;
    expect(Object.keys(filters)).toHaveLength(12);
    expect(generic.module_snapshot).toMatchObject({ module: "wiki", active_tabs: [] });

    window.history.replaceState({}, "", "/wiki?cellulare=3331234567&token=abc&other=ok");
    const sensitive = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(sensitive.module_snapshot).toEqual({ module: "wiki", filters: { cellulare: "[redacted]", other: "ok" }, active_tabs: [] });

    window.history.replaceState({}, "", "/unknown");
    const unknown = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(unknown.module_snapshot).toBeNull();
  });

  test("text sanitization keeps short phone-like runs and redacts tokens", async () => {
    window.history.replaceState({}, "", "/unknown");
    document.title = "Rif 1-------2 codice abcdefghijklmnopqrstuvwxyz123 tel +39 333 123 4567";
    const snapshot = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    expect(snapshot.page_title).toBe("Rif 1-------2 codice [redacted] tel +[redacted]");
  });

  test("defensive fallbacks for null DOM values", async () => {
    window.history.replaceState({}, "", "/catasto");
    document.body.innerHTML = `
      <div role="tab" aria-selected="true" id="tab">Tab</div>
      <span class="badge" id="badge">B</span>
      <input name="plain" id="plain" value="v" />
      <dt id="label">Comune</dt><dd id="value">X</dd>
    `;
    document.body.insertAdjacentHTML("afterbegin", `<span data-breadcrumb id="crumb">Crumb</span>`);
    for (const id of ["crumb", "tab", "badge", "label", "value"]) {
      Object.defineProperty(document.getElementById(id) as HTMLElement, "textContent", { configurable: true, get: () => null });
    }
    Object.defineProperty(document.getElementById("plain") as HTMLInputElement, "value", { configurable: true, get: () => null });
    Object.defineProperty(window, "getSelection", { configurable: true, value: undefined });

    const snapshot = (await captureWikiRequestArtifacts()).uiSnapshot as Snapshot;
    delete (window as { getSelection?: unknown }).getSelection;

    expect(snapshot.selected_text).toBeNull();
    expect(snapshot.breadcrumb).toEqual([]);
    expect(snapshot.active_tabs).toEqual([]);
    expect(snapshot.form_state).toEqual([{ tag: "input", type: "text", name: "plain", id: "plain", value: "", checked: false }]);
    expect(snapshot.module_snapshot).toMatchObject({ entity: { comune: null, badges: [] } });
  });

  test("renders a sanitized screenshot of the cloned page", async () => {
    enableCanvas();
    window.history.replaceState({}, "", "/unknown");
    document.head.innerHTML = `<style>.r450 { color: red; }</style>`;
    document.body.innerHTML = `
      <main>
        <p>Contatto mario.rossi@example.com</p>
        <p>  testo pulito  </p>
        <input name="codice_fiscale" value="" />
        <input aria-label="Indirizzo" />
        <input name="search" />
        <input type="checkbox" name="flag" />
        <input type="checkbox" name="off" checked />
        <textarea name="notes"></textarea>
        <textarea aria-label="Email"></textarea>
        <select name="choice"><option value="a">A</option><option value="b">B</option></select>
      </main>
    `;
    const inputs = document.querySelectorAll("input");
    inputs[0].value = "RSSMRA80A01H501U";
    inputs[1].value = "Via Roma 1";
    inputs[2].value = "chiave 12345678901";
    inputs[3].checked = true;
    inputs[4].checked = false;
    const textareas = document.querySelectorAll("textarea");
    textareas[0].value = "nota mario@example.com";
    textareas[1].value = "segreto";
    document.querySelector("select")!.value = "b";

    const artifacts = await captureWikiRequestArtifacts();
    expect(artifacts.screenshotFile).toBeInstanceOf(File);
    expect(artifacts.screenshotFile?.name).toBe("wiki-request-screenshot.jpg");
    expect(artifacts.screenshotFile?.type).toBe("image/jpeg");
    expect(artifacts.screenshotMeta).toEqual({
      format: "image/jpeg",
      capture_method: "svg_foreign_object",
      width: 1024,
      height: 768,
      scale: 1,
    });
    expect(ctx.scale).toHaveBeenCalledWith(1, 1);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:r450");

    const markup = await screenshotMarkup();
    expect(markup).toContain('width="1024" height="768" viewBox="0 0 1024 768"');
    expect(markup).toContain("<p>Contatto [redacted]</p>");
    expect(markup).toContain("<p>testo pulito</p>");
    expect(markup).not.toContain("mario");
    expect(markup).not.toContain("RSSMRA80A01H501U");
    expect(markup).not.toContain("Via Roma");
    expect(markup).not.toContain("12345678901");
    expect(markup).not.toContain("segreto");
    expect(markup).toContain('name="codice_fiscale" value="[redacted]"');
    expect(markup).toContain('aria-label="Indirizzo" value="[redacted]"');
    expect(markup).toContain('name="search" value="chiave [redacted]"');
    expect(markup).toMatch(/name="flag" value="on" checked="checked"/);
    expect(markup).toMatch(/name="off" value="on"\s*\/>/);
    expect(markup).toContain('<textarea name="notes">nota [redacted]</textarea>');
    expect(markup).toContain('<textarea aria-label="Email">[redacted]</textarea>');
    expect(markup.split("<style>.r450 { color: red; }</style>")).toHaveLength(3);
  });

  test("screenshot masks sensitive data at the tail of texts longer than 180 characters", async () => {
    enableCanvas();
    window.history.replaceState({}, "", "/unknown");
    const prefix = "ab ".repeat(55);
    document.body.innerHTML = `<p id="long">${prefix}mario.rossi@example.com RSSMRA80A01H501U</p>`;

    await captureWikiRequestArtifacts();

    const markup = await screenshotMarkup();
    expect(markup).toContain(`<p id="long">${prefix}[redacted] [re…</p>`);
    expect(markup).not.toContain("mario.rossi");
    expect(markup).not.toContain("example.com");
    expect(markup).not.toContain("RSSMRA80A01H501U");
  });

  test("screenshot empties whitespace-only and NBSP-only text nodes", async () => {
    enableCanvas();
    window.history.replaceState({}, "", "/unknown");
    document.body.innerHTML = `<p id="spaces">   </p><p id="nbsp">\u00a0 \u00a0</p><p id="mixed"> \u00a0testo\u00a0 </p>`;

    await captureWikiRequestArtifacts();

    const markup = await screenshotMarkup();
    expect(markup).toContain('<p id="spaces"></p>');
    expect(markup).toContain('<p id="nbsp"></p>');
    expect(markup).toContain('<p id="mixed">testo</p>');
    expect(markup).not.toContain("\u00a0");
  });

  test("screenshot scaling, missing blob type and missing clones", async () => {
    enableCanvas();
    window.history.replaceState({}, "", "/unknown");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 3200 });
    toBlobResult = new Blob(["jpeg"]);
    document.body.innerHTML = `<input name="a" value="1" /><input name="b" value="2" /><textarea>t</textarea><select><option>o</option></select>`;
    const originalClone = document.documentElement.cloneNode.bind(document.documentElement);
    vi.spyOn(document.documentElement, "cloneNode").mockImplementation((deep?: boolean) => {
      const clone = originalClone(deep) as HTMLElement;
      clone.querySelectorAll("input[name='b'], textarea, select").forEach((node) => node.remove());
      return clone;
    });

    const artifacts = await captureWikiRequestArtifacts();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });

    expect(artifacts.screenshotFile?.type).toBe("image/jpeg");
    expect(artifacts.screenshotMeta).toMatchObject({ width: 3200, scale: 0.5 });
    expect(ctx.scale).toHaveBeenCalledWith(0.5, 0.5);
    const markup = await screenshotMarkup();
    expect(markup).toContain('name="a" value="1"');
    expect(markup).not.toContain('name="b"');
  });

  test("screenshot failures fall back to the ui snapshot only", async () => {
    window.history.replaceState({}, "", "/unknown");
    vi.spyOn(document.documentElement, "cloneNode").mockReturnValueOnce(document.createTextNode("x"));
    expect(Object.keys(await captureWikiRequestArtifacts())).toEqual(["uiSnapshot"]);

    enableCanvas();
    toBlobResult = null;
    expect(Object.keys(await captureWikiRequestArtifacts())).toEqual(["uiSnapshot"]);

    imageOutcome = "error";
    expect(Object.keys(await captureWikiRequestArtifacts())).toEqual(["uiSnapshot"]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:r450");
  });

  test("unreadable stylesheets are skipped", async () => {
    enableCanvas();
    window.history.replaceState({}, "", "/unknown");
    const readable = { cssRules: [{ cssText: ".ok { margin: 0; }" }] };
    const unreadable = {
      get cssRules(): never {
        throw new Error("cross-origin");
      },
    };
    Object.defineProperty(document, "styleSheets", { configurable: true, value: [unreadable, readable] });

    await captureWikiRequestArtifacts();
    delete (document as { styleSheets?: unknown }).styleSheets;

    const markup = await screenshotMarkup();
    expect(markup).toContain(".ok { margin: 0; }");
  });
});
