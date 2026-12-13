import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, test, vi } from "vitest";

import { WikiRequestDetailPanel } from "@/features/wiki/WikiRequestDetailPanel";
import type { WikiRequestDuplicateCandidate, WikiRequestEvent, WikiRequestFamily } from "@/types/api";

import { makeWikiRequest } from "./wiki-request-filter-fixtures";

type PanelProps = ComponentProps<typeof WikiRequestDetailPanel>;

const selectOptions = [
  { value: "all", label: "Tutti" },
  { value: "new", label: "Nuova" },
  { value: "resolved", label: "Risolta" },
];

const priorityOptions = [
  { value: "all", label: "Tutte" },
  { value: "medium", label: "Media" },
  { value: "high", label: "Alta" },
];

const severityOptions = [
  { value: "all", label: "Tutte" },
  { value: "medium", label: "Media sev" },
  { value: "critical", label: "Critica" },
];

function makeCandidate(overrides: Partial<WikiRequestDuplicateCandidate> & Pick<WikiRequestDuplicateCandidate, "id">): WikiRequestDuplicateCandidate {
  return {
    user_question: `Candidato ${overrides.id}`,
    request_type: "bug_report",
    status: "new",
    module_key: null,
    page_path: null,
    created_by: null,
    assigned_to_name: null,
    created_at: "2026-06-11T09:00:00Z",
    similarity_score: 0.5,
    match_reason: "Motivo",
    ...overrides,
  };
}

function makeEvent(overrides: Partial<WikiRequestEvent> & Pick<WikiRequestEvent, "id">): WikiRequestEvent {
  return {
    request_id: "req-1",
    event_type: "status_changed",
    actor_username: null,
    from_status: null,
    to_status: null,
    payload: null,
    created_at: "2026-06-12T08:00:00Z",
    ...overrides,
  };
}

function buildProps(overrides: Partial<PanelProps> = {}): PanelProps {
  return {
    selectedRequest: makeWikiRequest({ id: "req-1" }),
    artifacts: [],
    artifactsLoading: false,
    screenshotPreviewUrl: null,
    downloadingArtifactId: null,
    onDownloadArtifact: vi.fn().mockResolvedValue(undefined),
    draftExternalTicketKey: "",
    draftExternalTicketUrl: "",
    draftDeliveryStatus: "discovery",
    draftDeliveryNotes: "",
    deliveryStatusOptions: [{ value: "discovery", label: "Discovery" }],
    onExternalTicketKeyChange: vi.fn(),
    onExternalTicketUrlChange: vi.fn(),
    onDeliveryStatusChange: vi.fn(),
    onDeliveryNotesChange: vi.fn(),
    family: null,
    linkedDuplicates: [],
    linkedDuplicatesLoading: false,
    duplicates: [],
    duplicatesLoading: false,
    unlinkingDuplicateId: null,
    promotingCanonicalId: null,
    markingDuplicateId: null,
    onUnlinkDuplicate: vi.fn().mockResolvedValue(undefined),
    onMakeCanonical: vi.fn().mockResolvedValue(undefined),
    onMarkDuplicate: vi.fn().mockResolvedValue(undefined),
    draftStatus: "new",
    onDraftStatusChange: vi.fn(),
    statusOptions: selectOptions,
    draftPriority: "medium",
    onDraftPriorityChange: vi.fn(),
    priorityOptions,
    draftSeverity: "medium",
    onDraftSeverityChange: vi.fn(),
    severityOptions,
    draftAssignedTo: "",
    onDraftAssignedToChange: vi.fn(),
    assignees: [],
    draftResolutionMessage: "",
    onDraftResolutionMessageChange: vi.fn(),
    draftNotes: "",
    onDraftNotesChange: vi.fn(),
    timelineLoading: false,
    timeline: [],
    error: null,
    successMessage: null,
    saving: false,
    onSave: vi.fn(),
    formatDateTime: (value: string) => `fmt(${value})`,
    statusBadgeClasses: (status) => `status-${status}`,
    statusLabel: (status) => `stato:${status}`,
    requestTypeLabel: (requestType) => `tipo:${requestType}`,
    priorityBadgeClasses: (priority) => `priority-${priority}`,
    priorityLabel: (priority) => `prio:${priority}`,
    severityBadgeClasses: (severity) => `severity-${severity}`,
    severityLabel: (severity) => `sev:${severity}`,
    ...overrides,
  };
}

function fieldCard(label: string): HTMLElement {
  const labelNode = screen.getByText(label, { selector: "p" });
  return labelNode.parentElement as HTMLElement;
}

describe("WikiRequestDetailPanel", () => {
  test("renders the empty state without a selected request", () => {
    render(<WikiRequestDetailPanel {...buildProps({ selectedRequest: null })} />);

    expect(screen.getByText("Seleziona una richiesta")).toBeInTheDocument();
    expect(screen.getByText("Apri un elemento dalla coda per aggiornare stato e note.")).toBeInTheDocument();
    expect(screen.queryByText("Dettaglio richiesta")).not.toBeInTheDocument();
  });

  test("renders fallbacks for a sparse request", () => {
    render(
      <WikiRequestDetailPanel
        {...buildProps({
          selectedRequest: makeWikiRequest({ id: "req-1", source_channel: "" }),
          timeline: [makeEvent({ id: "ev-bare", event_type: "viewed", actor_username: "bot" })],
        })}
      />,
    );

    expect(screen.getByText("stato:new")).toHaveClass("status-new");
    expect(screen.getByText("tipo:help_request")).toBeInTheDocument();
    expect(screen.getByText("Priorita prio:medium")).toHaveClass("priority-medium");
    expect(screen.getByText("Severita sev:medium")).toHaveClass("severity-medium");
    expect(screen.getByRole("link", { name: "Apri pagina richiesta" })).toHaveAttribute("href", "/wiki/requests/req-1");
    expect(screen.getByText("Creata da n/d il fmt(2026-06-10T10:00:00Z).")).toBeInTheDocument();

    expect(screen.getAllByText("Non assegnata").length).toBeGreaterThan(0);
    expect(screen.getByText("Serve presa in carico")).toBeInTheDocument();
    expect(screen.getByText("Da collegare")).toBeInTheDocument();
    expect(screen.getByText("Nessun ticket esterno")).toBeInTheDocument();
    expect(screen.getByText("Percorso non indicato")).toBeInTheDocument();
    expect(screen.getByText("Domanda req-1")).toBeInTheDocument();
    expect(screen.getByText("Nessuna risposta registrata.")).toBeInTheDocument();

    for (const label of ["Modulo", "Canale", "Impatto", "Pagina", "Conversation ID"]) {
      const card = fieldCard(label);
      expect(card).toHaveClass("rounded-2xl", "border", "border-gray-200", "bg-[#fafaf7]", "px-4", "py-3", "text-sm", "text-gray-700");
      expect(within(card).getByText(label)).toHaveClass("text-xs", "font-semibold", "uppercase", "tracking-[0.18em]", "text-gray-400");
    }
    expect(within(fieldCard("Modulo")).getByText("n/d")).toHaveAttribute("class", "mt-2");
    expect(within(fieldCard("Canale")).getByText("n/d")).toHaveAttribute("class", "mt-2");
    expect(within(fieldCard("Impatto")).getByText("n/d")).toHaveAttribute("class", "mt-2");
    expect(within(fieldCard("Pagina")).getByText("n/d")).toHaveAttribute("class", "mt-2 break-all");
    expect(within(fieldCard("Conversation ID")).getByText("n/d")).toHaveAttribute("class", "mt-2 break-all");

    expect(screen.queryByText("Caso canonico collegato")).not.toBeInTheDocument();
    expect(screen.queryByText("Questa richiesta e marcata come duplicata.")).not.toBeInTheDocument();
    expect(screen.queryByText("Caso canonico attuale")).not.toBeInTheDocument();
    expect(screen.getByText("Nessun duplicato collegato al caso canonico.")).toBeInTheDocument();
    expect(screen.getByText("Nessun caso simile abbastanza vicino nel backlog corrente.")).toBeInTheDocument();
    expect(screen.queryByText("Comportamento osservato")).not.toBeInTheDocument();
    expect(screen.queryByText("Feedback utente")).not.toBeInTheDocument();
    expect(screen.getByText("viewed")).toBeInTheDocument();
    expect(screen.getByText("bot", { selector: "p" })).toHaveTextContent(/^bot$/);
    expect(screen.queryByText("Nessun evento registrato.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva aggiornamento" })).toBeEnabled();
  });

  test("renders loading placeholders", () => {
    render(
      <WikiRequestDetailPanel
        {...buildProps({ linkedDuplicatesLoading: true, duplicatesLoading: true, timelineLoading: true, saving: true })}
      />,
    );

    expect(screen.getByText("Caricamento duplicati collegati...")).toBeInTheDocument();
    expect(screen.getByText("Sto cercando richieste simili...")).toBeInTheDocument();
    expect(screen.getByText("Caricamento timeline...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvataggio..." })).toBeDisabled();
  });

  test("renders a fully populated request and forwards interactions", () => {
    const selectedRequest = makeWikiRequest({
      id: "req-1",
      created_by: "mario.rossi",
      assigned_to: "anna.bianchi",
      assigned_to_name: "Anna Bianchi",
      delivery_status: "planned",
      external_ticket_key: "GAIA-12",
      page_path: "/catasto/particelle",
      agent_response: "Risposta registrata",
      module_key: "catasto",
      source_channel: "support_page",
      impact_scope: "team",
      conversation_id: "conv-9",
      canonical_request_id: "req-0",
      canonical_request_question: "Domanda canonica",
      canonical_request_status: "planned",
      observed_behavior: "Errore 500",
      expected_behavior: "Lista caricata",
      desired_outcome: "Export funzionante",
      user_feedback_rating: "helpful",
      user_feedback_notes: "Grazie",
      user_feedback_submitted_at: "2026-06-13T10:00:00Z",
    });
    const family: WikiRequestFamily = {
      canonical_request: makeWikiRequest({ id: "req-0", user_question: "Domanda famiglia", created_by: "luca", module_key: "riordino" }),
      linked_duplicates: [],
      family_size: 3,
      affected_users: 2,
      latest_created_at: "2026-06-14T10:00:00Z",
    };
    const linkedDuplicates = [
      makeCandidate({
        id: "dup-a",
        created_by: "paolo",
        assigned_to_name: "Gino",
        module_key: "utenze",
        page_path: "/utenze",
      }),
      makeCandidate({ id: "req-1" }),
    ];
    const duplicates = [
      makeCandidate({
        id: "sim-a",
        similarity_score: 0.876,
        match_reason: "Stessa pagina",
        module_key: "catasto",
        page_path: "/catasto",
        created_by: "sara",
        assigned_to_name: "Gino",
      }),
      makeCandidate({ id: "sim-b", similarity_score: 0.4, match_reason: "Testo simile" }),
    ];
    const timeline = [
      makeEvent({ id: "ev-1", event_type: "status_changed", actor_username: "admin", from_status: "new", to_status: "triaged", payload: { note: "ok", count: 2 } }),
      makeEvent({ id: "ev-2", event_type: "assigned", to_status: "planned" }),
      makeEvent({ id: "ev-3", event_type: "note_added", from_status: "triaged" }),
    ];
    const props = buildProps({
      selectedRequest,
      family,
      linkedDuplicates,
      duplicates,
      timeline,
      assignees: [
        { username: "anna.bianchi", full_name: "Anna Bianchi", role: "admin" },
        { username: "gino", full_name: null, role: "operator" },
      ],
      draftAssignedTo: "anna.bianchi",
      error: "Errore salvataggio",
      successMessage: "Salvato",
    });

    render(<WikiRequestDetailPanel {...props} />);

    expect(screen.getByText("Creata da mario.rossi il fmt(2026-06-10T10:00:00Z).")).toBeInTheDocument();
    expect(screen.getAllByText("Anna Bianchi").length).toBeGreaterThan(0);
    expect(screen.getByText("anna.bianchi")).toBeInTheDocument();
    expect(screen.getAllByText("planned").length).toBeGreaterThan(0);
    expect(screen.getAllByText("GAIA-12").length).toBeGreaterThan(0);
    expect(screen.getByText("Risposta registrata")).toBeInTheDocument();

    expect(within(fieldCard("Modulo")).getByText("catasto")).toHaveAttribute("class", "mt-2");
    expect(within(fieldCard("Canale")).getByText("support_page")).toHaveAttribute("class", "mt-2");
    expect(within(fieldCard("Impatto")).getByText("team")).toHaveAttribute("class", "mt-2");
    expect(within(fieldCard("Pagina")).getByText("/catasto/particelle")).toHaveAttribute("class", "mt-2 break-all");
    expect(within(fieldCard("Conversation ID")).getByText("conv-9")).toHaveAttribute("class", "mt-2 break-all");

    expect(screen.getByText("Caso canonico collegato")).toBeInTheDocument();
    expect(screen.getByText("Questa richiesta e marcata come duplicata.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Domanda canonica" })).toHaveAttribute("href", "/wiki/requests/req-0");
    expect(screen.getByText(/· stato planned/)).toBeInTheDocument();

    expect(screen.getByText("3 casi")).toBeInTheDocument();
    expect(screen.getByText("2 utenti")).toBeInTheDocument();
    expect(screen.getByText("Domanda famiglia")).toBeInTheDocument();
    expect(screen.getByText("luca · modulo riordino · ultimo caso fmt(2026-06-14T10:00:00Z)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri canonico" })).toHaveAttribute("href", "/wiki/requests/req-0");

    expect(screen.getByText("Candidato dup-a")).toBeInTheDocument();
    expect(screen.getByText("paolo · assegnata a Gino · modulo utenze · /utenze")).toBeInTheDocument();
    const unlinkButtons = screen.getAllByRole("button", { name: "Sgancia" });
    expect(unlinkButtons).toHaveLength(1);
    fireEvent.click(unlinkButtons[0]);
    expect(props.onUnlinkDuplicate).toHaveBeenCalledWith("dup-a");
    const canonicalButtons = screen.getAllByRole("button", { name: "Rendi canonico" });
    expect(canonicalButtons).toHaveLength(2);
    fireEvent.click(canonicalButtons[1]);
    expect(props.onMakeCanonical).toHaveBeenCalledWith("req-1");

    expect(screen.getByText("88% match")).toBeInTheDocument();
    expect(screen.getByText("40% match")).toBeInTheDocument();
    expect(screen.getByText("Stessa pagina · modulo catasto · /catasto")).toBeInTheDocument();
    expect(screen.getByText("sara · assegnata a Gino · fmt(2026-06-11T09:00:00Z)")).toBeInTheDocument();
    expect(screen.getByText("Testo simile")).toBeInTheDocument();
    expect(screen.getAllByText("n/d · fmt(2026-06-11T09:00:00Z)")).toHaveLength(1);
    const markButtons = screen.getAllByRole("button", { name: "Segna come duplicata" });
    fireEvent.click(markButtons[1]);
    expect(props.onMarkDuplicate).toHaveBeenCalledWith("sim-b");
    expect(screen.getAllByRole("link", { name: "Apri caso" }).map((link) => link.getAttribute("href"))).toEqual([
      "/wiki/requests/dup-a",
      "/wiki/requests/req-1",
      "/wiki/requests/sim-a",
      "/wiki/requests/sim-b",
    ]);

    for (const [label, value] of [
      ["Comportamento osservato", "Errore 500"],
      ["Comportamento atteso", "Lista caricata"],
      ["Esito desiderato", "Export funzionante"],
    ]) {
      const card = fieldCard(label);
      expect(card).toHaveClass("rounded-2xl", "border", "border-gray-200", "bg-[#fafaf7]", "px-4", "py-3", "text-sm", "text-gray-700");
      expect(within(card).getByText(value)).toHaveAttribute("class", "mt-2 whitespace-pre-wrap");
    }

    expect(screen.getByText("Utile / risolto")).toBeInTheDocument();
    expect(screen.getByText("Grazie")).toBeInTheDocument();
    expect(screen.getByText("Inviato fmt(2026-06-13T10:00:00Z)")).toBeInTheDocument();

    const statusSelect = screen.getByRole("combobox", { name: "Stato" });
    expect(within(statusSelect).getAllByRole("option").map((option) => option.textContent)).toEqual(["Nuova", "Risolta"]);
    fireEvent.change(statusSelect, { target: { value: "resolved" } });
    expect(props.onDraftStatusChange).toHaveBeenCalledWith("resolved");

    const prioritySelect = screen.getByRole("combobox", { name: "Priorita" });
    expect(within(prioritySelect).getAllByRole("option").map((option) => option.textContent)).toEqual(["Media", "Alta"]);
    fireEvent.change(prioritySelect, { target: { value: "high" } });
    expect(props.onDraftPriorityChange).toHaveBeenCalledWith("high");

    const severitySelect = screen.getByRole("combobox", { name: "Severita" });
    expect(within(severitySelect).getAllByRole("option").map((option) => option.textContent)).toEqual(["Media sev", "Critica"]);
    fireEvent.change(severitySelect, { target: { value: "critical" } });
    expect(props.onDraftSeverityChange).toHaveBeenCalledWith("critical");

    const assigneeSelect = screen.getByRole("combobox", { name: "Assegnatario" });
    expect(within(assigneeSelect).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Non assegnata",
      "Anna Bianchi · admin",
      "gino · operator",
    ]);
    fireEvent.change(assigneeSelect, { target: { value: "gino" } });
    expect(props.onDraftAssignedToChange).toHaveBeenCalledWith("gino");

    fireEvent.change(screen.getByRole("textbox", { name: "Messaggio per l'utente" }), { target: { value: "Risolto" } });
    expect(props.onDraftResolutionMessageChange).toHaveBeenCalledWith("Risolto");
    fireEvent.change(screen.getByRole("textbox", { name: "Note admin" }), { target: { value: "Nota" } });
    expect(props.onDraftNotesChange).toHaveBeenCalledWith("Nota");

    expect(screen.getByText("status changed")).toBeInTheDocument();
    expect(screen.getByText("admin · new → triaged")).toBeInTheDocument();
    expect(screen.getByText("note: ok")).toBeInTheDocument();
    expect(screen.getByText("count: 2")).toBeInTheDocument();
    expect(screen.getByText("sistema · n/d → planned")).toBeInTheDocument();
    expect(screen.getByText("sistema · triaged → n/d")).toBeInTheDocument();

    expect(screen.getByText("Errore salvataggio")).toBeInTheDocument();
    expect(screen.getByText("Salvato")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salva aggiornamento" }));
    expect(props.onSave).toHaveBeenCalledTimes(1);
  });

  test("renders in-flight duplicate actions and partial canonical data", () => {
    const selectedRequest = makeWikiRequest({
      id: "req-1",
      canonical_request_id: "req-0",
      expected_behavior: "Solo atteso",
      user_feedback_rating: "not_helpful",
      user_feedback_notes: "Ancora rotto",
    });
    const family: WikiRequestFamily = {
      canonical_request: makeWikiRequest({ id: "req-0" }),
      linked_duplicates: [],
      family_size: 1,
      affected_users: 1,
      latest_created_at: null,
    };
    render(
      <WikiRequestDetailPanel
        {...buildProps({
          selectedRequest,
          family,
          linkedDuplicates: [makeCandidate({ id: "dup-a" })],
          duplicates: [makeCandidate({ id: "sim-a" })],
          unlinkingDuplicateId: "dup-a",
          promotingCanonicalId: "dup-a",
          markingDuplicateId: "sim-a",
        })}
      />,
    );

    expect(screen.getByRole("link", { name: "req-0" })).toHaveAttribute("href", "/wiki/requests/req-0");
    expect(screen.queryByText(/· stato/)).not.toBeInTheDocument();
    expect(screen.getByText("n/d", { selector: "p.text-emerald-800" })).toBeInTheDocument();
    expect(screen.getByText("n/d", { selector: "p.text-xs.text-gray-500" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sgancio..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Aggiorno..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Collegamento..." })).toBeDisabled();

    expect(within(fieldCard("Comportamento osservato")).getByText("n/d")).toHaveAttribute("class", "mt-2 whitespace-pre-wrap");
    expect(within(fieldCard("Comportamento atteso")).getByText("Solo atteso")).toHaveAttribute("class", "mt-2 whitespace-pre-wrap");
    expect(within(fieldCard("Esito desiderato")).getByText("n/d")).toHaveAttribute("class", "mt-2 whitespace-pre-wrap");

    expect(screen.getByText("Non risolto / incompleto")).toBeInTheDocument();
    expect(screen.getByText("Ancora rotto")).toBeInTheDocument();
    expect(screen.getByText("Inviato fmt(2026-06-10T10:00:00Z)")).toBeInTheDocument();
  });

  test("renders feedback timestamp without notes", () => {
    const selectedRequest = makeWikiRequest({
      id: "req-1",
      desired_outcome: "Solo esito",
      user_feedback_submitted_at: "2026-06-15T10:00:00Z",
    });
    render(<WikiRequestDetailPanel {...buildProps({ selectedRequest })} />);

    expect(within(fieldCard("Esito desiderato")).getByText("Solo esito")).toBeInTheDocument();
    expect(screen.getByText("Non risolto / incompleto")).toBeInTheDocument();
    expect(screen.getByText("Inviato fmt(2026-06-15T10:00:00Z)")).toBeInTheDocument();
    expect(screen.queryByText("Ancora rotto")).not.toBeInTheDocument();
    expect(screen.getByText("Nessun evento registrato.")).toBeInTheDocument();
  });
});
