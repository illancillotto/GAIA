import { render } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { CollaboratorTemplateSummary } from "@/components/presenze/collaborator-template-summary";
import type { PresenzeScheduleBootstrapCollaboratorSuggestion } from "@/types/api";

function suggestion(
  extra: Partial<PresenzeScheduleBootstrapCollaboratorSuggestion> = {},
): PresenzeScheduleBootstrapCollaboratorSuggestion {
  return {
    collaborator_id: "c-1",
    employee_code: "C-1",
    collaborator_name: "ROSSI MARIO",
    company_code: "53",
    dominant_schedule_code: null,
    schedule_codes: [],
    assigned_template_code: null,
    suggested_template_code: null,
    suggested_template_label: null,
    suggestion_confidence: "none",
    suggestion_reason: null,
    already_assigned: false,
    configuration_status: "unassigned",
    configuration_notes: [],
    ...extra,
  };
}

const cases: Array<{
  name: string;
  extra: Partial<PresenzeScheduleBootstrapCollaboratorSuggestion>;
  assignedTemplateCode: string | null;
  text: string;
  highlighted: string | null;
}> = [
  {
    name: "assigned, different suggestion",
    extra: { already_assigned: true, assigned_template_code: "OP", suggested_template_code: "OPE0714_1E3SAB" },
    assignedTemplateCode: "OP",
    text: "Template assegnato: OP · suggerito ora: OPE0714_1E3SAB",
    highlighted: "OP",
  },
  {
    name: "assigned, same suggestion",
    extra: { already_assigned: true, assigned_template_code: "IMP1_STD", suggested_template_code: "IMP1_STD" },
    assignedTemplateCode: "IMP1_STD",
    text: "Template assegnato: IMP1_STD",
    highlighted: "IMP1_STD",
  },
  {
    name: "assigned, no suggestion",
    extra: { already_assigned: true, assigned_template_code: "IMP1_STD" },
    assignedTemplateCode: "IMP1_STD",
    text: "Template assegnato: IMP1_STD",
    highlighted: "IMP1_STD",
  },
  {
    name: "assigned code resolved from current suggestion",
    extra: { already_assigned: true, suggested_template_code: "IMP1_STD" },
    assignedTemplateCode: "IMP1_STD",
    text: "Template assegnato: IMP1_STD · risolto da proposta corrente",
    highlighted: "IMP1_STD",
  },
  {
    name: "assigned without any code",
    extra: { already_assigned: true },
    assignedTemplateCode: null,
    text: "Template assegnato: n/d",
    highlighted: "n/d",
  },
  {
    name: "proposal",
    extra: { suggested_template_code: "IMP1_RIENTRO", suggested_template_label: "Rientro" },
    assignedTemplateCode: null,
    text: "Proposta: Rientro (IMP1_RIENTRO)",
    highlighted: "Rientro",
  },
  {
    name: "no suggestion",
    extra: {},
    assignedTemplateCode: null,
    text: "Nessun template suggerito dai codici osservati.",
    highlighted: null,
  },
];

describe("CollaboratorTemplateSummary", () => {
  test.each(cases)("$name", ({ extra, assignedTemplateCode, text, highlighted }) => {
    const { container } = render(
      <CollaboratorTemplateSummary assignedTemplateCode={assignedTemplateCode} suggestion={suggestion(extra)} />,
    );

    const box = container.firstElementChild as HTMLElement;
    expect(container.childElementCount).toBe(1);
    expect(box.tagName).toBe("DIV");
    expect(box.className).toBe("rounded-2xl border border-gray-100 bg-gray-50 px-3 py-3 text-sm text-gray-700");
    expect(box.textContent).toBe(text);
    const strong = box.querySelector("span.font-medium");
    expect(strong?.textContent ?? null).toBe(highlighted);
  });
});
