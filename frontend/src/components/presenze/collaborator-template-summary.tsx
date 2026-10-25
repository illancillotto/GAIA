import type { PresenzeScheduleBootstrapCollaboratorSuggestion } from "@/types/api";

type CollaboratorTemplateSummaryProps = {
  suggestion: PresenzeScheduleBootstrapCollaboratorSuggestion;
  assignedTemplateCode: string | null;
};

export function CollaboratorTemplateSummary({ suggestion, assignedTemplateCode }: CollaboratorTemplateSummaryProps) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 px-3 py-3 text-sm text-gray-700">
      {suggestion.already_assigned ? (
        <>
          Template assegnato: <span className="font-medium">{assignedTemplateCode ?? "n/d"}</span>
          {suggestion.assigned_template_code == null && assignedTemplateCode ? " · risolto da proposta corrente" : ""}
          {suggestion.suggested_template_code && suggestion.assigned_template_code && suggestion.assigned_template_code !== suggestion.suggested_template_code
            ? ` · suggerito ora: ${suggestion.suggested_template_code}`
            : ""}
        </>
      ) : suggestion.suggested_template_code ? (
        <>
          Proposta: <span className="font-medium">{suggestion.suggested_template_label}</span> ({suggestion.suggested_template_code})
        </>
      ) : (
        "Nessun template suggerito dai codici osservati."
      )}
    </div>
  );
}
