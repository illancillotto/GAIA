import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DeliveryWarnings, warningLabels } from "@/components/communications/eligibility-override";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/communications-api", () => ({ communications: mocks.api }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("keeps unknown reason codes and free-text warnings readable", () => {
  expect(warningLabels("Sollecito non eleggibile: codice_nuovo, storico_non_verificato"))
    .toEqual(["codice_nuovo", "Manca uno storico collegato e verificato."]);
  expect(warningLabels("Prenotazione Poste in corso")).toEqual(["Prenotazione Poste in corso"]);
});

it.each([
  ["resolves", () => Promise.resolve({ warnings: ["Avviso"], fingerprint: "a".repeat(64) })],
  ["rejects", () => Promise.reject(new Error("Invio bloccato"))],
])("tolerates a check that %s after the notice is closed", async (_case, answer) => {
  let settle!: () => void;
  const pending = new Promise<void>((resolve) => { settle = resolve; });
  mocks.api.mockImplementation(() => pending.then(answer));
  const { unmount } = render(<DeliveryWarnings token="token" sourceId="source" channel="pec" ready create={vi.fn()} />);
  unmount();
  settle();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(mocks.api).toHaveBeenCalledTimes(1);
});
