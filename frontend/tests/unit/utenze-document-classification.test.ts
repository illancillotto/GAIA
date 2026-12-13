import { describe, expect, test } from "vitest";

import {
  documentConfidenceLabel, getDocumentSmartCategory, getDocumentSmartLabel, getDocumentSmartPriority,
} from "@/lib/utenze-document-classification";

describe("Utenze document classification", () => {
  test.each([
    ["ingiunzione", "legal_action", "Azioni legali", 100],
    ["notifica", "notification", "Notifiche e relate", 90],
    ["corrispondenza", "delivery_proof", "Prove invio e PEC", 80],
    ["estratto_debito", "debt_payment", "Pagamenti e debito", 70],
    ["irrigation_application", "irrigation_application", "Domande utenza irrigua", 65],
    ["visura", "cadastral", "Visure e catasto", 60],
    ["contratto", "contract", "Contratti e convenzioni", 50],
    ["pratica_interna", "internal_practice", "Pratiche interne", 40],
    ["altro", "other", "Altro da classificare", 10],
  ] as const)("resolves %s from either category or type", (type, category, label, priority) => {
    for (const document of [{ doc_type: type }, { smart_category: category, doc_type: "unmapped" }]) {
      expect(getDocumentSmartLabel(document)).toBe(label);
      expect(getDocumentSmartPriority(document)).toBe(priority);
    }
    expect(getDocumentSmartCategory({ doc_type: type })).toBe(type);
    expect(getDocumentSmartCategory({ smart_category: category, doc_type: type })).toBe(category);
  });

  test("keeps explicit values and falls back from category to type to the default", () => {
    const document = { smart_category: "legal_action", doc_type: "contratto" };
    expect(getDocumentSmartPriority({ ...document, smart_priority: 0 })).toBe(0);
    expect(getDocumentSmartLabel({ ...document, smart_category_label: "" })).toBe("");
    expect(getDocumentSmartLabel(document)).toBe("Azioni legali");
    expect(getDocumentSmartLabel({ ...document, smart_category: "custom" })).toBe("Contratti e convenzioni");
    expect(getDocumentSmartLabel({})).toBe("Altro da classificare");
    expect(getDocumentSmartPriority({})).toBe(10);
    expect(getDocumentSmartCategory({})).toBe("other");
  });

  test("labels absent confidence and exact thresholds", () => {
    expect(documentConfidenceLabel({})).toBe("bassa");
    expect(documentConfidenceLabel({ smart_confidence: 0.6 })).toBe("media");
    expect(documentConfidenceLabel({ smart_confidence: 0.85 })).toBe("alta");
  });
});
