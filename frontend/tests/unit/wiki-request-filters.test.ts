import { describe, expect, test } from "vitest";

import {
  SUPPORT_REQUEST_TYPES,
  buildRequestSearchHaystack,
  isSupportRequest,
  matchesDeliveryFilter,
  matchesTicketFilter,
  matchesWikiRequestFilters,
  type WikiRequestFilterState,
} from "@/features/wiki/request-filters";

import { filterCases, filterCorpus, makeWikiRequest } from "./wiki-request-filter-fixtures";

const noFilters: WikiRequestFilterState = {
  supportOnly: false,
  status: "all",
  category: "all",
  requestType: "all",
  priority: "all",
  severity: "all",
  delivery: "all",
  ticket: "all",
};

describe("wiki request filters", () => {
  test.each(filterCases)("$name", ({ supportOnly, filters, query, expected }) => {
    const state = { ...noFilters, ...filters, supportOnly: Boolean(supportOnly) } as WikiRequestFilterState;
    // The page passes useDeferredValue(query.trim().toLowerCase()).
    const normalizedQuery = (query ?? "").trim().toLowerCase();
    expect(filterCorpus.filter((item) => matchesWikiRequestFilters(item, state, normalizedQuery)).map((item) => item.id)).toEqual(expected);
  });

  test("support request types are the five support-console types", () => {
    expect(SUPPORT_REQUEST_TYPES).toEqual(["help_request", "bug_report", "access_issue", "data_issue", "other_request"]);
    expect(isSupportRequest(makeWikiRequest({ id: "a", request_type: "data_issue" }))).toBe(true);
    expect(isSupportRequest(makeWikiRequest({ id: "b", request_type: "feature_request" }))).toBe(false);
  });

  test("delivery filter treats any falsy delivery status as missing", () => {
    expect(matchesDeliveryFilter(makeWikiRequest({ id: "a", delivery_status: null }), "missing")).toBe(true);
    expect(matchesDeliveryFilter(makeWikiRequest({ id: "b", delivery_status: "" }), "missing")).toBe(true);
    expect(matchesDeliveryFilter(makeWikiRequest({ id: "c", delivery_status: "planned" }), "missing")).toBe(false);
    expect(matchesDeliveryFilter(makeWikiRequest({ id: "d", delivery_status: "planned" }), "released")).toBe(false);
    expect(matchesDeliveryFilter(makeWikiRequest({ id: "e", delivery_status: null }), "all")).toBe(true);
  });

  test("ticket filter links on key or url", () => {
    const keyOnly = makeWikiRequest({ id: "a", external_ticket_key: "K" });
    const urlOnly = makeWikiRequest({ id: "b", external_ticket_url: "https://t" });
    const none = makeWikiRequest({ id: "c" });
    expect([keyOnly, urlOnly, none].map((item) => matchesTicketFilter(item, "linked"))).toEqual([true, true, false]);
    expect([keyOnly, urlOnly, none].map((item) => matchesTicketFilter(item, "unlinked"))).toEqual([false, false, true]);
    expect([keyOnly, urlOnly, none].map((item) => matchesTicketFilter(item, "all"))).toEqual([true, true, true]);
  });

  test("search haystack keeps the 18 fields in order joined by a space", () => {
    const item = makeWikiRequest({
      id: "x",
      user_question: "Q",
      agent_response: "A",
      created_by: "C",
      admin_notes: "N",
      assigned_to: "AT",
      assigned_to_name: "ATN",
      external_ticket_key: "K",
      external_ticket_url: "U",
      delivery_status: "planned",
      delivery_notes: "DN",
      module_key: "M",
      request_type: "bug_report",
      page_path: "/P",
      severity: "high",
      source_channel: "widget",
      category: "question",
      status: "new",
      priority: "low",
    });
    expect(buildRequestSearchHaystack(item)).toBe("q a c n at atn k u planned dn m bug_report /p high widget question new low");
    expect(buildRequestSearchHaystack(makeWikiRequest({ id: "y", user_question: "Solo" }))).toBe(
      "solo           help_request  medium widget support_request new medium",
    );
  });
});
