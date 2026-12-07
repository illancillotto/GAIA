import type { AnagraficaDocument } from "@/types/api";

type ClassificationFields = Partial<Pick<AnagraficaDocument,
  "doc_type" | "smart_category" | "smart_category_label" | "smart_priority" | "smart_confidence"
>>;

const categories = {
  legal_action: { priority: 100, label: "Azioni legali" },
  notification: { priority: 90, label: "Notifiche e relate" },
  delivery_proof: { priority: 80, label: "Prove invio e PEC" },
  debt_payment: { priority: 70, label: "Pagamenti e debito" },
  irrigation_application: { priority: 65, label: "Domande utenza irrigua" },
  cadastral: { priority: 60, label: "Visure e catasto" },
  contract: { priority: 50, label: "Contratti e convenzioni" },
  internal_practice: { priority: 40, label: "Pratiche interne" },
  other: { priority: 10, label: "Altro da classificare" },
};

const byCategory = new Map(Object.entries(categories));
const byType = new Map(Object.entries({
  ingiunzione: categories.legal_action,
  notifica: categories.notification,
  corrispondenza: categories.delivery_proof,
  estratto_debito: categories.debt_payment,
  irrigation_application: categories.irrigation_application,
  visura: categories.cadastral,
  contratto: categories.contract,
  pratica_interna: categories.internal_practice,
  altro: categories.other,
}));

function defaultClassification(document: ClassificationFields) {
  return byCategory.get(document.smart_category ?? "") ?? byType.get(document.doc_type ?? "") ?? categories.other;
}

export function getDocumentSmartPriority(document: ClassificationFields): number {
  return document.smart_priority ?? defaultClassification(document).priority;
}

export function getDocumentSmartLabel(document: ClassificationFields): string {
  return document.smart_category_label ?? defaultClassification(document).label;
}

export function getDocumentSmartCategory(document: ClassificationFields): string {
  return document.smart_category ?? document.doc_type ?? "other";
}

export function documentConfidenceLabel(document: ClassificationFields): string {
  const confidence = document.smart_confidence ?? 0;
  if (confidence >= 0.85) return "alta";
  if (confidence >= 0.6) return "media";
  return "bassa";
}
