import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { WikiRequestsPage } from "@/features/wiki/WikiRequestsPage";
import type { WikiRequest, WikiRequestArtifact, WikiRequestFamily } from "@/types/api";

import { type FilterKey, filterCases, filterCorpus, makeWikiRequest } from "./wiki-request-filter-fixtures";

type CapturedProps = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- captured child props are exercised dynamically

const captured = vi.hoisted(() => ({
  filters: null as CapturedProps | null,
  list: null as CapturedProps | null,
  detail: null as CapturedProps | null,
}));

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  downloadWikiRequestArtifact: vi.fn(),
  getWikiRequestArtifacts: vi.fn(),
  getWikiRequestAssignees: vi.fn(),
  getWikiRequestDuplicates: vi.fn(),
  getWikiRequestEvents: vi.fn(),
  getWikiRequestFamily: vi.fn(),
  getWikiRequestLinkedDuplicates: vi.fn(),
  getWikiRequests: vi.fn(),
  makeWikiRequestCanonical: vi.fn(),
  markWikiRequestDuplicate: vi.fn(),
  unlinkWikiRequestDuplicate: vi.fn(),
  updateWikiRequest: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));

vi.mock("@/lib/api", () => ({
  downloadWikiRequestArtifact: mocks.downloadWikiRequestArtifact,
  getWikiRequestArtifacts: mocks.getWikiRequestArtifacts,
  getWikiRequestAssignees: mocks.getWikiRequestAssignees,
  getWikiRequestDuplicates: mocks.getWikiRequestDuplicates,
  getWikiRequestEvents: mocks.getWikiRequestEvents,
  getWikiRequestFamily: mocks.getWikiRequestFamily,
  getWikiRequestLinkedDuplicates: mocks.getWikiRequestLinkedDuplicates,
  getWikiRequests: mocks.getWikiRequests,
  makeWikiRequestCanonical: mocks.makeWikiRequestCanonical,
  markWikiRequestDuplicate: mocks.markWikiRequestDuplicate,
  unlinkWikiRequestDuplicate: mocks.unlinkWikiRequestDuplicate,
  updateWikiRequest: mocks.updateWikiRequest,
}));

vi.mock("@/features/wiki/WikiRequestsFilters", () => ({
  WikiRequestsFilters: (props: CapturedProps) => {
    captured.filters = props;
    return <div data-testid="filters" />;
  },
}));

vi.mock("@/features/wiki/WikiRequestsList", () => ({
  WikiRequestsList: (props: CapturedProps) => {
    captured.list = props;
    return (
      <ul data-testid="list" data-loading={String(props.loading)} data-selected={props.selectedId ?? ""}>
        {(props.filteredItems as WikiRequest[]).map((item) => (
          <li key={item.id}>{item.id}</li>
        ))}
      </ul>
    );
  },
}));

vi.mock("@/features/wiki/WikiRequestDetailPanel", () => ({
  WikiRequestDetailPanel: (props: CapturedProps) => {
    captured.detail = props;
    return (
      <div data-testid="detail">
        <span data-testid="detail-selected">{props.selectedRequest?.id ?? "none"}</span>
        <span data-testid="detail-error">{props.error ?? ""}</span>
        <span data-testid="detail-success">{props.successMessage ?? ""}</span>
        <span data-testid="detail-preview">{props.screenshotPreviewUrl ?? ""}</span>
      </div>
    );
  },
}));

const filterCallback: Record<FilterKey, string> = {
  status: "onStatusChange",
  category: "onCategoryChange",
  requestType: "onRequestTypeChange",
  priority: "onPriorityChange",
  severity: "onSeverityChange",
  delivery: "onDeliveryChange",
  ticket: "onTicketChange",
};

const filterProp: Record<FilterKey, string> = {
  status: "statusFilter",
  category: "categoryFilter",
  requestType: "requestTypeFilter",
  priority: "priorityFilter",
  severity: "severityFilter",
  delivery: "deliveryFilter",
  ticket: "ticketFilter",
};

function listedIds(): string[] {
  return Array.from(screen.getByTestId("list").querySelectorAll("li")).map((node) => node.textContent ?? "");
}

function props(name: "filters" | "list" | "detail"): CapturedProps {
  const value = captured[name];
  if (!value) {
    throw new Error(`${name} not rendered`);
  }
  return value;
}

async function renderLoaded(element: React.ReactElement) {
  const view = render(element);
  await waitFor(() => expect(screen.getByTestId("list").dataset.loading).toBe("false"));
  return view;
}

const screenshotArtifact: WikiRequestArtifact = {
  id: "artifact-screen",
  request_id: "r1",
  artifact_type: "screenshot",
  filename: "screen.jpg",
  mime_type: "image/jpeg",
  payload: null,
  created_by: "utente",
  created_at: "2026-06-10T10:00:00Z",
} as WikiRequestArtifact;

describe("WikiRequestsPage", () => {
  beforeEach(() => {
    captured.filters = null;
    captured.list = null;
    captured.detail = null;
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:wiki-request"),
      revokeObjectURL: vi.fn(),
    });
    mocks.getStoredAccessToken.mockReset();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiRequests.mockReset();
    mocks.getWikiRequests.mockResolvedValue(filterCorpus);
    mocks.getWikiRequestAssignees.mockReset();
    mocks.getWikiRequestAssignees.mockResolvedValue([]);
    mocks.getWikiRequestEvents.mockReset();
    mocks.getWikiRequestEvents.mockResolvedValue([]);
    mocks.getWikiRequestArtifacts.mockReset();
    mocks.getWikiRequestArtifacts.mockResolvedValue([]);
    mocks.getWikiRequestDuplicates.mockReset();
    mocks.getWikiRequestDuplicates.mockResolvedValue([]);
    mocks.getWikiRequestLinkedDuplicates.mockReset();
    mocks.getWikiRequestLinkedDuplicates.mockResolvedValue([]);
    mocks.getWikiRequestFamily.mockReset();
    mocks.getWikiRequestFamily.mockResolvedValue(null);
    mocks.downloadWikiRequestArtifact.mockReset();
    mocks.downloadWikiRequestArtifact.mockResolvedValue(new Blob(["x"]));
    mocks.updateWikiRequest.mockReset();
    mocks.markWikiRequestDuplicate.mockReset();
    mocks.unlinkWikiRequestDuplicate.mockReset();
    mocks.makeWikiRequestCanonical.mockReset();
  });

  describe("filter predicate characterization", () => {
    test.each(filterCases)("$name", async ({ supportOnly, filters, query, expected }) => {
      await renderLoaded(<WikiRequestsPage supportOnly={supportOnly} />);
      act(() => {
        for (const [key, value] of Object.entries(filters ?? {})) {
          props("filters")[filterCallback[key as FilterKey]](value);
        }
        if (query !== undefined) {
          props("filters").onQueryChange(query);
        }
      });
      for (const [key, value] of Object.entries(filters ?? {})) {
        expect(props("filters")[filterProp[key as FilterKey]]).toBe(value);
      }
      await waitFor(() => expect(listedIds()).toEqual(expected));
    });

    test("support scope drives the summary counters independently from the filters", async () => {
      await renderLoaded(<WikiRequestsPage supportOnly />);
      act(() => props("filters").onStatusChange("new"));
      await waitFor(() => expect(listedIds()).toEqual(["r1"]));
      expect(screen.getByText("Totale richieste").parentElement).toHaveTextContent("5");
      expect(screen.getByText("Console supporto")).toBeInTheDocument();
    });

    test("full backlog summary counts every item", async () => {
      await renderLoaded(<WikiRequestsPage />);
      expect(screen.getByText("Totale richieste").parentElement).toHaveTextContent("7");
      expect(screen.getByText("Backlog richieste")).toBeInTheDocument();
    });

    test("filtering out the selected request keeps it selected from the full list", async () => {
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      act(() => props("filters").onStatusChange("planned"));
      await waitFor(() => expect(listedIds()).toEqual(["r2"]));
      expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1");
    });

    test("an unknown selected id falls back to the first filtered item", async () => {
      await renderLoaded(<WikiRequestsPage initialRequestId="missing" supportOnly />);
      await waitFor(() => expect(screen.getByTestId("list").dataset.selected).toBe("r1"));
    });
  });

  describe("loading", () => {
    test("shows the empty state without a session", async () => {
      mocks.getStoredAccessToken.mockReturnValue(null);
      render(<WikiRequestsPage />);
      expect(await screen.findByText("Richieste Wiki non disponibili")).toBeInTheDocument();
      expect(screen.getByText("Sessione non disponibile.")).toBeInTheDocument();
    });

    test("shows the load error message", async () => {
      mocks.getWikiRequests.mockRejectedValue(new Error("boom"));
      render(<WikiRequestsPage />);
      expect(await screen.findByText("boom")).toBeInTheDocument();
    });

    test("shows a default message for non-Error failures", async () => {
      mocks.getWikiRequests.mockRejectedValue("nope");
      render(<WikiRequestsPage />);
      expect(await screen.findByText("Errore caricamento richieste Wiki")).toBeInTheDocument();
    });

    test("renders without selection when there are no requests", async () => {
      mocks.getWikiRequests.mockResolvedValue([]);
      await renderLoaded(<WikiRequestsPage />);
      expect(screen.getByTestId("detail-selected")).toHaveTextContent("none");
      expect(screen.getByText("n/d")).toBeInTheDocument();
    });

    test("selected-request side loads reset when the session disappears", async () => {
      mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      expect(mocks.getWikiRequestEvents).not.toHaveBeenCalled();
      expect(mocks.getWikiRequestArtifacts).not.toHaveBeenCalled();
      expect(mocks.getWikiRequestDuplicates).not.toHaveBeenCalled();
      expect(mocks.getWikiRequestLinkedDuplicates).not.toHaveBeenCalled();
    });

    test("side load failures are swallowed", async () => {
      mocks.getWikiRequestEvents.mockRejectedValue(new Error("events"));
      mocks.getWikiRequestArtifacts.mockRejectedValue(new Error("artifacts"));
      mocks.getWikiRequestDuplicates.mockRejectedValue(new Error("duplicates"));
      mocks.getWikiRequestLinkedDuplicates.mockRejectedValue(new Error("linked"));
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(props("detail").timelineLoading).toBe(false));
      await waitFor(() => expect(props("detail").linkedDuplicatesLoading).toBe(false));
      expect(props("detail").timeline).toEqual([]);
      expect(props("detail").artifacts).toEqual([]);
      expect(props("detail").duplicates).toEqual([]);
      expect(props("detail").family).toBeNull();
    });

    test("screenshot preview is replaced and revoked when the selection changes", async () => {
      mocks.getWikiRequestArtifacts.mockImplementation(async (_token: string, requestId: string) =>
        requestId === "r1" ? [screenshotArtifact] : [],
      );
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-preview")).toHaveTextContent("blob:wiki-request"));
      act(() => props("list").onSelect("r2"));
      await waitFor(() => expect(screen.getByTestId("detail-preview")).toHaveTextContent(""));
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:wiki-request");

      mocks.getWikiRequestArtifacts.mockResolvedValue([screenshotArtifact]);
      act(() => props("list").onSelect("r1"));
      await waitFor(() => expect(screen.getByTestId("detail-preview")).toHaveTextContent("blob:wiki-request"));
      mocks.getWikiRequestArtifacts.mockResolvedValue([screenshotArtifact]);
      act(() => props("list").onSelect("r3"));
      await waitFor(() => expect(mocks.downloadWikiRequestArtifact).toHaveBeenCalledWith("token", "r3", "artifact-screen"));

      mocks.getWikiRequestArtifacts.mockRejectedValue(new Error("fail"));
      act(() => props("list").onSelect("r4"));
      await waitFor(() => expect(screen.getByTestId("detail-preview")).toHaveTextContent(""));
    });

    test("screenshot preview is cleared when the selection disappears", async () => {
      mocks.getWikiRequestArtifacts.mockResolvedValue([screenshotArtifact]);
      mocks.getWikiRequests.mockResolvedValue([filterCorpus[0]]);
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-preview")).toHaveTextContent("blob:wiki-request"));
      act(() => props("list").onSelect("ghost"));
      // The transient empty selection clears the preview, then the first item is re-selected.
      await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:wiki-request"));
      await waitFor(() => expect(screen.getByTestId("list").dataset.selected).toBe("r1"));
    });

    test("screenshot preview clears without revoking when none was set", async () => {
      mocks.getWikiRequests.mockResolvedValue([filterCorpus[0], filterCorpus[1]]);
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(mocks.getWikiRequestArtifacts).toHaveBeenCalledWith("token", "r1"));
      act(() => props("list").onSelect("ghost"));
      await waitFor(() => expect(screen.getByTestId("list").dataset.selected).toBe("r1"));
      mocks.getWikiRequestArtifacts.mockRejectedValue(new Error("fail"));
      act(() => props("list").onSelect("r2"));
      await waitFor(() => expect(mocks.getWikiRequestArtifacts).toHaveBeenCalledWith("token", "r2"));
      await waitFor(() => expect(props("detail").artifactsLoading).toBe(false));
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    });
  });

  describe("drafts", () => {
    test("drafts mirror the selected request and fall back to defaults", async () => {
      const full = makeWikiRequest({
        id: "full",
        status: "planned",
        priority: "high",
        severity: "critical",
        assigned_to: "user-1",
        resolution_message: "Risolto",
        admin_notes: "Note",
        external_ticket_key: "GAIA-9",
        external_ticket_url: "https://t/9",
        delivery_status: "released",
        delivery_notes: "Deploy",
      });
      mocks.getWikiRequests.mockResolvedValue([full, makeWikiRequest({ id: "empty" })]);
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(props("detail").draftStatus).toBe("planned"));
      expect(props("detail")).toMatchObject({
        draftPriority: "high",
        draftSeverity: "critical",
        draftAssignedTo: "user-1",
        draftResolutionMessage: "Risolto",
        draftNotes: "Note",
        draftExternalTicketKey: "GAIA-9",
        draftExternalTicketUrl: "https://t/9",
        draftDeliveryStatus: "released",
        draftDeliveryNotes: "Deploy",
      });
      act(() => props("list").onSelect("empty"));
      await waitFor(() => expect(props("detail").draftStatus).toBe("new"));
      expect(props("detail")).toMatchObject({
        draftPriority: "medium",
        draftSeverity: "medium",
        draftAssignedTo: "",
        draftResolutionMessage: "",
        draftNotes: "",
        draftExternalTicketKey: "",
        draftExternalTicketUrl: "",
        draftDeliveryStatus: "discovery",
        draftDeliveryNotes: "",
      });
    });
  });

  describe("save", () => {
    test("saves the drafts and replaces the item", async () => {
      mocks.updateWikiRequest.mockResolvedValue({ ...filterCorpus[0], status: "triaged" });
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      act(() => {
        props("detail").onDraftStatusChange("triaged");
        props("detail").onDraftPriorityChange("high");
        props("detail").onDraftSeverityChange("low");
        props("detail").onDraftAssignedToChange("user-2");
        props("detail").onDraftResolutionMessageChange("Fatto");
        props("detail").onDraftNotesChange("Nota");
        props("detail").onExternalTicketKeyChange("K-1");
        props("detail").onExternalTicketUrlChange("https://k/1");
        props("detail").onDeliveryStatusChange("planned");
        props("detail").onDeliveryNotesChange("Pianificato");
      });
      await act(async () => {
        await props("detail").onSave();
      });
      expect(mocks.updateWikiRequest).toHaveBeenCalledWith("token", "r1", {
        status: "triaged",
        priority: "high",
        severity: "low",
        assigned_to: "user-2",
        resolution_message: "Fatto",
        admin_notes: "Nota",
        external_ticket_key: "K-1",
        external_ticket_url: "https://k/1",
        delivery_status: "planned",
        delivery_notes: "Pianificato",
      });
      expect((props("list").filteredItems as WikiRequest[])[0].status).toBe("triaged");
      // Replacing the item re-runs the draft sync effect, which clears the success message.
      expect(screen.getByTestId("detail-success")).toHaveTextContent("");
    });

    test("sends nulls for empty drafts and reports errors", async () => {
      mocks.updateWikiRequest.mockRejectedValueOnce(new Error("save failed")).mockRejectedValueOnce("x");
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      await act(async () => {
        await props("detail").onSave();
      });
      expect(mocks.updateWikiRequest).toHaveBeenCalledWith("token", "r1", {
        status: "new",
        priority: "medium",
        severity: "medium",
        assigned_to: null,
        resolution_message: null,
        admin_notes: null,
        external_ticket_key: null,
        external_ticket_url: null,
        delivery_status: "discovery",
        delivery_notes: null,
      });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("save failed");
      await act(async () => {
        await props("detail").onSave();
      });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("Errore aggiornamento richiesta Wiki");
    });
  });

  describe("handlers guards", () => {
    test("handlers without a selected request do nothing", async () => {
      mocks.getWikiRequests.mockResolvedValue([]);
      await renderLoaded(<WikiRequestsPage />);
      await act(async () => {
        await props("detail").onSave();
        await props("detail").onMarkDuplicate("c1");
        await props("detail").onDownloadArtifact(screenshotArtifact);
      });
      expect(mocks.updateWikiRequest).not.toHaveBeenCalled();
      expect(mocks.markWikiRequestDuplicate).not.toHaveBeenCalled();
      expect(mocks.downloadWikiRequestArtifact).not.toHaveBeenCalled();
    });

    test("handlers without a session report it", async () => {
      mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      for (const action of [
        () => props("detail").onSave(),
        () => props("detail").onMarkDuplicate("c1"),
        () => props("detail").onUnlinkDuplicate("c1"),
        () => props("detail").onMakeCanonical("c1"),
        () => props("detail").onDownloadArtifact(screenshotArtifact),
      ]) {
        await act(async () => {
          await action();
        });
        expect(screen.getByTestId("detail-error")).toHaveTextContent("Sessione non disponibile.");
      }
      expect(mocks.updateWikiRequest).not.toHaveBeenCalled();
      expect(mocks.unlinkWikiRequestDuplicate).not.toHaveBeenCalled();
      expect(mocks.makeWikiRequestCanonical).not.toHaveBeenCalled();
    });
  });

  describe("duplicates", () => {
    test("marks the selected request as duplicate and reloads its relations", async () => {
      const updated = { ...filterCorpus[0], status: "duplicate" as const };
      const family = { canonical_request: filterCorpus[1], linked_duplicates: [], family_size: 2, affected_users: 1, latest_created_at: null };
      mocks.markWikiRequestDuplicate.mockResolvedValueOnce(updated).mockRejectedValueOnce(new Error("mark failed")).mockRejectedValueOnce("x");
      mocks.getWikiRequestFamily.mockResolvedValue(family);
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      act(() => props("detail").onDraftNotesChange("note dup"));
      await act(async () => {
        await props("detail").onMarkDuplicate("r2");
      });
      expect(mocks.markWikiRequestDuplicate).toHaveBeenCalledWith("token", "r1", { canonical_request_id: "r2", admin_notes: "note dup" });
      expect((props("list").filteredItems as WikiRequest[])[0].status).toBe("duplicate");
      expect(props("detail").family).toEqual(family);
      act(() => props("detail").onDraftNotesChange(""));
      await act(async () => {
        await props("detail").onMarkDuplicate("r2");
      });
      expect(mocks.markWikiRequestDuplicate).toHaveBeenLastCalledWith("token", "r1", { canonical_request_id: "r2", admin_notes: null });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("mark failed");
      await act(async () => {
        await props("detail").onMarkDuplicate("r2");
      });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("Errore collegamento duplicato");
    });

    test("unlinks a duplicate for the selected request and for others", async () => {
      mocks.unlinkWikiRequestDuplicate
        .mockResolvedValueOnce({ ...filterCorpus[0], status: "triaged" })
        .mockResolvedValueOnce({ ...filterCorpus[2], status: "new" })
        .mockRejectedValueOnce(new Error("unlink failed"))
        .mockRejectedValueOnce("x");
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      await act(async () => {
        await props("detail").onUnlinkDuplicate("r1");
      });
      expect(props("detail").draftStatus).toBe("triaged");
      await act(async () => {
        await props("detail").onUnlinkDuplicate("r3");
      });
      expect(mocks.getWikiRequestEvents).toHaveBeenLastCalledWith("token", "r1");
      await act(async () => {
        await props("detail").onUnlinkDuplicate("r3");
      });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("unlink failed");
      await act(async () => {
        await props("detail").onUnlinkDuplicate("r3");
      });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("Errore nello sgancio del duplicato");
    });

    test("unlinks without a selected request", async () => {
      mocks.getWikiRequests.mockResolvedValue([]);
      mocks.unlinkWikiRequestDuplicate.mockResolvedValue(filterCorpus[0]);
      await renderLoaded(<WikiRequestsPage />);
      await act(async () => {
        await props("detail").onUnlinkDuplicate("r1");
      });
      expect(mocks.getWikiRequestEvents).not.toHaveBeenCalled();
      expect(mocks.getWikiRequestFamily).not.toHaveBeenCalled();
      expect(screen.getByTestId("detail-success")).toHaveTextContent("Duplicato sganciato dal caso canonico.");
    });

    test("promotes a canonical request and rewrites the family", async () => {
      const canonical = { ...filterCorpus[2], status: "triaged" as const };
      const family: WikiRequestFamily = {
        canonical_request: canonical,
        linked_duplicates: [],
        family_size: 3,
        affected_users: 2,
        latest_created_at: null,
      };
      mocks.makeWikiRequestCanonical.mockResolvedValueOnce(family).mockRejectedValueOnce(new Error("promote failed")).mockRejectedValueOnce("x");
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      act(() => props("detail").onDraftNotesChange("promo"));
      await act(async () => {
        await props("detail").onMakeCanonical("r4");
      });
      expect(mocks.makeWikiRequestCanonical).toHaveBeenCalledWith("token", "r4", { admin_notes: "promo" });
      const items = props("list").filteredItems as WikiRequest[];
      expect(items.find((item) => item.id === "r1")).toMatchObject({
        status: "duplicate",
        canonical_request_id: "r3",
        canonical_request_question: canonical.user_question,
        canonical_request_status: "triaged",
      });
      expect(items.filter((item) => item.id === "r3")).toHaveLength(2);
      expect(items.find((item) => item.id === "r2")).toEqual(filterCorpus[1]);
      expect(screen.getByTestId("detail-selected")).toHaveTextContent("r3");
      act(() => props("detail").onDraftNotesChange(""));
      await act(async () => {
        await props("detail").onMakeCanonical("r4");
      });
      expect(mocks.makeWikiRequestCanonical).toHaveBeenLastCalledWith("token", "r4", { admin_notes: null });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("promote failed");
      await act(async () => {
        await props("detail").onMakeCanonical("r4");
      });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("Errore nel cambio del caso canonico");
    });

    test("promoting the selected request keeps it as canonical", async () => {
      const family: WikiRequestFamily = {
        canonical_request: filterCorpus[0],
        linked_duplicates: [],
        family_size: 1,
        affected_users: 1,
        latest_created_at: null,
      };
      mocks.makeWikiRequestCanonical.mockResolvedValue(family);
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      await act(async () => {
        await props("detail").onMakeCanonical("r2");
      });
      const items = props("list").filteredItems as WikiRequest[];
      expect(items.find((item) => item.id === "r1")).toEqual(filterCorpus[0]);
    });
  });

  describe("artifacts download", () => {
    test("downloads json artifacts locally and binary artifacts from the api", async () => {
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
      await act(async () => {
        await props("detail").onDownloadArtifact({ ...screenshotArtifact, artifact_type: "ui_snapshot", payload: { a: 1 } });
        await props("detail").onDownloadArtifact({ ...screenshotArtifact, artifact_type: "screenshot_meta", payload: null });
        await props("detail").onDownloadArtifact(screenshotArtifact);
        await props("detail").onDownloadArtifact({ ...screenshotArtifact, filename: null });
      });
      expect(click).toHaveBeenCalledTimes(4);
      expect(mocks.downloadWikiRequestArtifact).toHaveBeenCalledWith("token", "r1", "artifact-screen");
      expect(screen.getByTestId("detail-success")).toHaveTextContent("Artifact scaricato.");
      click.mockRestore();
    });

    test("reports download errors", async () => {
      await renderLoaded(<WikiRequestsPage />);
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      mocks.downloadWikiRequestArtifact.mockRejectedValueOnce(new Error("download failed")).mockRejectedValueOnce("x");
      await act(async () => {
        await props("detail").onDownloadArtifact(screenshotArtifact);
      });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("download failed");
      await act(async () => {
        await props("detail").onDownloadArtifact(screenshotArtifact);
      });
      expect(screen.getByTestId("detail-error")).toHaveTextContent("Errore download artifact");
    });
  });

  describe("export and detail mode", () => {
    test("exports linked tickets of the current filter as csv", async () => {
      mocks.getWikiRequests.mockResolvedValue([
        ...filterCorpus,
        makeWikiRequest({ id: "q", user_question: 'Domanda "quotata"', external_ticket_key: "Q-1" }),
      ]);
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
      const blobs: string[] = [];
      const OriginalBlob = Blob;
      vi.stubGlobal(
        "Blob",
        class extends OriginalBlob {
          constructor(parts: BlobPart[], options?: BlobPropertyBag) {
            super(parts, options);
            blobs.push(parts.map(String).join(""));
          }
        },
      );
      await renderLoaded(<WikiRequestsPage />);
      expect(screen.getByText("3 richieste con ticket nel filtro corrente.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Esporta ticket CSV" }));
      expect(click).toHaveBeenCalledTimes(1);
      const csv = blobs.at(-1) ?? "";
      expect(csv.split("\n")[0]).toBe(
        "request_id,status,priority,severity,delivery_status,external_ticket_key,external_ticket_url,module_key,page_path,created_by,user_question",
      );
      expect(csv).toContain('"q","new","medium","medium","","Q-1","","","","","Domanda ""quotata"""');
      expect(csv.split("\n")).toHaveLength(4);
      expect(screen.getByTestId("detail-success")).toHaveTextContent("Export ticket generato.");
      click.mockRestore();
      vi.stubGlobal("Blob", OriginalBlob);
    });

    test("export is disabled without linked tickets", async () => {
      mocks.getWikiRequests.mockResolvedValue([filterCorpus[0]]);
      await renderLoaded(<WikiRequestsPage />);
      const button = screen.getByRole("button", { name: "Esporta ticket CSV" });
      expect(button).toBeDisabled();
      expect(screen.getByText("0 richieste con ticket nel filtro corrente.")).toBeInTheDocument();
    });

    test("detail mode shows the active case and nearby backlog", async () => {
      await renderLoaded(<WikiRequestsPage initialRequestId="r2" />);
      expect(await screen.findByText("Vista caso")).toBeInTheDocument();
      expect(screen.getByText("Caso attivo").parentElement).toHaveTextContent("GAIA-1");
      fireEvent.click(screen.getByRole("button", { name: /Non trovo la funzione Export/ }));
      await waitFor(() => expect(screen.getByTestId("detail-selected")).toHaveTextContent("r1"));
      expect(screen.getByText("Caso attivo").parentElement).not.toHaveTextContent("GAIA-1");
    });

    test("detail mode without siblings shows the empty hint", async () => {
      mocks.getWikiRequests.mockResolvedValue([filterCorpus[0]]);
      await renderLoaded(<WikiRequestsPage initialRequestId="r1" />);
      expect(await screen.findByText("Nessun altro caso nel filtro corrente.")).toBeInTheDocument();
    });

    test("support mode ignores the initial request for detail mode", async () => {
      await renderLoaded(<WikiRequestsPage initialRequestId="r1" supportOnly />);
      expect(screen.getByText("Inbox supporto orientata al triage")).toBeInTheDocument();
      expect(screen.queryByText("Caso attivo")).not.toBeInTheDocument();
    });

    test.each([
      {
        name: "detail mode",
        element: <WikiRequestsPage initialRequestId="r1" />,
        eyebrow: "Vista caso",
        title: "Dettaglio operativo della richiesta selezionata",
        description:
          "Questa vista privilegia il caso corrente: contesto, artifact, timeline, deduplica e collegamento al delivery restano leggibili senza perdere del tutto il backlog vicino.",
      },
      {
        name: "support mode",
        element: <WikiRequestsPage initialRequestId="r1" supportOnly />,
        eyebrow: "Console supporto",
        title: "Inbox supporto orientata al triage",
        description:
          "Leggi velocemente il carico, individua i casi urgenti, apri il dettaglio e aggiorna stato, assegnazione e delivery senza cambiare contesto.",
      },
      {
        name: "backlog mode",
        element: <WikiRequestsPage />,
        eyebrow: "Backlog richieste",
        title: "Panoramica richieste generate dal Wiki",
        description: "Vista di governo su richieste, duplicati, artifact e collegamenti verso il delivery.",
      },
    ])("$name heading copy", async ({ element, eyebrow, title, description }) => {
      await renderLoaded(element);
      const heading = screen.getByRole("heading", { level: 1 });
      expect(heading).toHaveTextContent(title);
      expect(heading.previousElementSibling).toHaveTextContent(eyebrow);
      expect(heading.nextElementSibling).toHaveTextContent(description);
    });
  });

  describe("presentation helpers passed to children", () => {
    test("status, priority, severity and type helpers", async () => {
      await renderLoaded(<WikiRequestsPage />);
      const list = props("list");
      expect(
        ["new", "triaged", "investigating", "waiting_user", "planned", "resolved", "duplicate", "rejected", "other"].map((value) => [
          list.statusLabel(value),
          list.statusBadgeClasses(value),
        ]),
      ).toEqual([
        ["Nuova", "border-emerald-200 bg-emerald-50 text-emerald-700"],
        ["Triaged", "border-amber-200 bg-amber-50 text-amber-700"],
        ["Investigating", "border-orange-200 bg-orange-50 text-orange-700"],
        ["Waiting user", "border-violet-200 bg-violet-50 text-violet-700"],
        ["Planned", "border-blue-200 bg-blue-50 text-blue-700"],
        ["Resolved", "border-green-200 bg-green-50 text-green-700"],
        ["Duplicate", "border-gray-200 bg-gray-50 text-gray-700"],
        ["Rejected", "border-rose-200 bg-rose-50 text-rose-700"],
        ["other", "border-emerald-200 bg-emerald-50 text-emerald-700"],
      ]);
      expect(
        ["help_request", "bug_report", "feature_request", "access_issue", "data_issue", "other_request", "x"].map(list.requestTypeLabel),
      ).toEqual(["Supporto operativo", "Problema / anomalia", "Nuova funzionalità", "Problema di accesso", "Problema dati", "Altro", "x"]);
      expect(["low", "medium", "high", "urgent", "x"].map((value) => [list.priorityLabel(value), list.priorityBadgeClasses(value)])).toEqual([
        ["Bassa", "border-gray-200 bg-gray-50 text-gray-600"],
        ["Media", "border-blue-200 bg-blue-50 text-blue-700"],
        ["Alta", "border-amber-200 bg-amber-50 text-amber-700"],
        ["Urgente", "border-red-200 bg-red-50 text-red-700"],
        ["x", "border-blue-200 bg-blue-50 text-blue-700"],
      ]);
      expect(["low", "medium", "high", "critical", "x"].map((value) => [list.severityLabel(value), list.severityBadgeClasses(value)])).toEqual([
        ["Bassa", "border-gray-200 bg-gray-50 text-gray-600"],
        ["Media", "border-blue-200 bg-blue-50 text-blue-700"],
        ["Alta", "border-amber-200 bg-amber-50 text-amber-700"],
        ["Critica", "border-red-200 bg-red-50 text-red-700"],
        ["x", "border-blue-200 bg-blue-50 text-blue-700"],
      ]);
      expect(list.formatDateTime("not-a-date")).toBe("not-a-date");
      expect(list.formatDateTime("2026-06-10T10:00:00Z")).toMatch(/10\/06\/26/);
    });

    test("average resolution ignores invalid and negative durations", async () => {
      mocks.getWikiRequests.mockResolvedValue([
        makeWikiRequest({ id: "a", status: "resolved", created_at: "2026-06-10T10:00:00Z", updated_at: "2026-06-10T12:00:00Z" }),
        makeWikiRequest({ id: "b", status: "resolved", created_at: "2026-06-10T10:00:00Z", updated_at: "2026-06-10T15:00:00Z" }),
        makeWikiRequest({ id: "c", status: "resolved", created_at: "bad", updated_at: "2026-06-10T15:00:00Z" }),
        makeWikiRequest({ id: "d", status: "resolved", created_at: "2026-06-10T10:00:00Z", updated_at: "bad" }),
        makeWikiRequest({ id: "e", status: "resolved", created_at: "2026-06-10T12:00:00Z", updated_at: "2026-06-10T10:00:00Z" }),
        makeWikiRequest({ id: "f", status: "new", assigned_to: "user" }),
      ]);
      await renderLoaded(<WikiRequestsPage />);
      expect(screen.getByText("Tempo medio").parentElement).toHaveTextContent("4h");
      expect(screen.getByText("Da assegnare").parentElement).toHaveTextContent("5");
    });

    test("average resolution is n/d when no resolved duration is valid", async () => {
      mocks.getWikiRequests.mockResolvedValue([makeWikiRequest({ id: "c", status: "resolved", created_at: "bad" })]);
      await renderLoaded(<WikiRequestsPage />);
      expect(screen.getByText("Tempo medio").parentElement).toHaveTextContent("n/d");
    });
  });

  describe("screenshot preview replacement characterization", () => {
    test("every artifact outcome revokes exactly the previous preview url", async () => {
      let counter = 0;
      const createObjectURL = vi.fn(() => `blob:preview-${++counter}`);
      const revokeObjectURL = vi.fn();
      vi.stubGlobal("URL", { ...URL, createObjectURL, revokeObjectURL });
      const artifactsByRequest: Record<string, WikiRequestArtifact[] | Error> = {
        r1: [screenshotArtifact],
        r2: [{ ...screenshotArtifact, id: "artifact-r2" }],
        r3: [{ ...screenshotArtifact, id: "meta", artifact_type: "ui_snapshot" }],
        r4: new Error("artifacts"),
      };
      mocks.getWikiRequestArtifacts.mockImplementation(async (_token: string, requestId: string) => {
        const outcome = artifactsByRequest[requestId];
        if (outcome instanceof Error) {
          throw outcome;
        }
        return outcome;
      });
      const preview = () => screen.getByTestId("detail-preview").textContent;
      const view = await renderLoaded(<WikiRequestsPage />);

      await waitFor(() => expect(preview()).toBe("blob:preview-1"));
      expect(revokeObjectURL.mock.calls).toEqual([]);

      act(() => props("list").onSelect("r2"));
      await waitFor(() => expect(preview()).toBe("blob:preview-2"));
      expect(mocks.downloadWikiRequestArtifact).toHaveBeenLastCalledWith("token", "r2", "artifact-r2");
      expect(revokeObjectURL.mock.calls).toEqual([["blob:preview-1"], ["blob:preview-1"]]);

      act(() => props("list").onSelect("r3"));
      await waitFor(() => expect(preview()).toBe(""));
      await waitFor(() => expect(props("detail").artifactsLoading).toBe(false));
      expect(props("detail").artifacts).toEqual(artifactsByRequest.r3);
      expect(revokeObjectURL.mock.calls.slice(2)).toEqual([["blob:preview-2"], ["blob:preview-2"]]);

      act(() => props("list").onSelect("r1"));
      await waitFor(() => expect(preview()).toBe("blob:preview-3"));
      expect(revokeObjectURL).toHaveBeenCalledTimes(4);

      act(() => props("list").onSelect("r4"));
      await waitFor(() => expect(preview()).toBe(""));
      await waitFor(() => expect(props("detail").artifactsLoading).toBe(false));
      expect(props("detail").artifacts).toEqual([]);
      expect(revokeObjectURL.mock.calls.slice(4)).toEqual([["blob:preview-3"], ["blob:preview-3"]]);

      act(() => props("list").onSelect("r1"));
      await waitFor(() => expect(preview()).toBe("blob:preview-4"));
      act(() => props("list").onSelect("ghost"));
      await waitFor(() => expect(preview()).toBe("blob:preview-5"));
      expect(screen.getByTestId("list").dataset.selected).toBe("r1");
      expect(revokeObjectURL.mock.calls.slice(6)).toEqual([["blob:preview-4"], ["blob:preview-4"]]);

      view.unmount();
      expect(revokeObjectURL.mock.calls.slice(8)).toEqual([["blob:preview-5"]]);
      expect(createObjectURL).toHaveBeenCalledTimes(5);
    });
  });
});
