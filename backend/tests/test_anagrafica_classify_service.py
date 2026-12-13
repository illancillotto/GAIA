from app.modules.utenze.services.classify_service import (
    classify_filename,
    classify_filenames,
    derive_document_smart_classification,
)


def test_classify_ingiunzione_filename() -> None:
    doc_type, source = classify_filename("INGIUNZIONE-2024.pdf")

    assert doc_type == "ingiunzione"
    assert source == "auto"


def test_classify_notifica_filename() -> None:
    doc_type, source = classify_filename("Relata_notifica_messo.pdf")

    assert doc_type == "notifica"
    assert source == "auto"


def test_classify_pratica_interna_filename() -> None:
    doc_type, source = classify_filename("PE_Prot5620.gif")

    assert doc_type == "pratica_interna"
    assert source == "auto"


def test_classify_altro_when_no_pattern_matches() -> None:
    doc_type, source = classify_filename("foto_documento_generico.png")

    assert doc_type == "altro"
    assert source == "auto"


def test_derive_smart_category_from_saved_doc_type() -> None:
    smart = derive_document_smart_classification(
        filename="documento_generico.pdf",
        doc_type="ingiunzione",
        classification_source="manual",
    )

    assert smart.category == "legal_action"
    assert smart.priority == 100
    assert smart.confidence == 1.0


def test_derive_smart_category_for_incass_payment_notice_filename() -> None:
    smart = derive_document_smart_classification(
        filename="avviso_pagamento_incass_2026.pdf",
        doc_type="altro",
        classification_source="auto",
    )

    assert smart.category == "debt_payment"
    assert smart.label == "Pagamenti e debito"


def test_derive_smart_category_for_pec_receipt_filename() -> None:
    smart = derive_document_smart_classification(
        filename="ricevuta_consegna_objman.eml",
        doc_type="altro",
        classification_source="auto",
        extension=".eml",
    )

    assert smart.category == "delivery_proof"
    assert smart.priority > 70


def test_derive_smart_category_for_cadastral_visura_filename() -> None:
    smart = derive_document_smart_classification(
        filename="visura_catastale_2026.pdf",
        doc_type="altro",
        classification_source="auto",
    )

    assert smart.category == "cadastral"


def test_derive_smart_category_for_irrigation_application_filename() -> None:
    smart = derive_document_smart_classification(
        filename="P_U_8209_24_Rif31-Verifica_domanda_utenza_irrigua_2024.pdf",
        doc_type="altro",
        classification_source="auto",
    )

    assert smart.category == "irrigation_application"
    assert smart.label == "Domande utenza irrigua"


def test_derive_smart_category_for_dui_folder_like_filename() -> None:
    smart = derive_document_smart_classification(
        filename="Dui2025",
        doc_type="altro",
        classification_source="auto",
    )

    assert smart.category == "irrigation_application"


def test_derive_smart_category_for_dui_cancellation_filename() -> None:
    smart = derive_document_smart_classification(
        filename="P_U_1571_25_DEIAS_DAVIDE_P_E_7655_annull_DUI.pdf",
        doc_type="altro",
        classification_source="auto",
    )

    assert smart.category == "irrigation_application"


def test_derive_smart_category_saved_doc_type_is_normalized_and_auto_confidence() -> None:
    smart = derive_document_smart_classification(
        filename="ingiunzione.pdf",
        doc_type="  VISURA ",
        classification_source="auto",
    )

    assert smart.category == "cadastral"
    assert smart.label == "Visure e catasto"
    assert smart.priority == 60
    assert smart.confidence == 0.85
    assert smart.reason == "tipo documento salvato: visura"


def test_derive_smart_category_saved_doc_type_without_source_uses_auto_confidence() -> None:
    smart = derive_document_smart_classification(filename="x.pdf", doc_type="corrispondenza")

    assert smart.category == "delivery_proof"
    assert smart.confidence == 0.85
    assert smart.reason == "tipo documento salvato: corrispondenza"


def test_derive_smart_category_altro_doc_type_falls_back_to_filename_rules() -> None:
    smart = derive_document_smart_classification(
        filename="relata.pdf",
        doc_type="altro",
        classification_source="manual",
    )

    assert smart.category == "notification"
    assert smart.confidence == 0.72
    assert smart.reason == "nome file contiene riferimenti a notifica/relata"


def test_derive_smart_category_unknown_or_missing_doc_type_uses_filename_rules() -> None:
    unknown = derive_document_smart_classification(filename="contratto.pdf", doc_type="sconosciuto")
    missing = derive_document_smart_classification(filename="contratto.pdf", doc_type=None)  # type: ignore[arg-type]

    assert unknown == missing
    assert unknown.category == "contract"
    assert unknown.reason == "nome file contiene riferimenti a contratto/convenzione"


def test_derive_smart_category_first_matching_rule_wins() -> None:
    smart = derive_document_smart_classification(
        filename="visura_relata_ingiunzione.pdf",
        doc_type="altro",
    )

    assert smart.category == "legal_action"
    assert smart.priority == 100
    assert smart.reason == "nome file contiene riferimenti a ingiunzione"


def test_derive_smart_category_uses_basename_only() -> None:
    smart = derive_document_smart_classification(filename="/nas/ingiunzione/foto.png", doc_type="altro")

    assert smart.category == "other"


def test_derive_smart_category_searches_extension_and_notes() -> None:
    by_extension = derive_document_smart_classification(filename="foto", doc_type="altro", extension=".eml")
    by_notes = derive_document_smart_classification(
        filename="foto.png",
        doc_type="altro",
        extension="",
        notes="visura storica",
    )

    assert by_extension.category == "delivery_proof"
    assert by_notes.category == "cadastral"
    assert by_notes.reason == "nome file contiene riferimenti a visura o catasto"


def test_derive_smart_category_empty_metadata_does_not_join_extra_separators() -> None:
    joined = derive_document_smart_classification(filename="dui", doc_type="altro", extension="", notes=None)
    missing_filename = derive_document_smart_classification(
        filename=None,  # type: ignore[arg-type]
        doc_type="altro",
        extension=None,
        notes="",
    )

    assert joined.category == "irrigation_application"
    assert missing_filename.category == "other"
    assert missing_filename.label == "Altro da classificare"
    assert missing_filename.priority == 10
    assert missing_filename.confidence == 0.2
    assert missing_filename.reason is None


def test_classify_altro_for_empty_basename() -> None:
    assert classify_filename("archivio/  ") == ("altro", "auto")


def test_classify_filenames_keeps_input_order() -> None:
    assert classify_filenames(["visura.pdf", "lettera.pdf"]) == [
        ("visura.pdf", "visura", "auto"),
        ("lettera.pdf", "corrispondenza", "auto"),
    ]
