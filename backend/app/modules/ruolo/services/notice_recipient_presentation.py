"""The address block of the notice, independent of financial payment fields."""

import html


def recipient_tax_code(item):
    return (item.payload_json or {}).get("recipient_copy", {}).get("tax_code", item.codice_fiscale)


def notice_recipient_html(payload, fields):
    copy = payload.get("recipient_copy")
    if copy:
        recipient = copy["recipient"]
        name = copy["name"]
        tax_code = copy["tax_code"]
        address = recipient["address"]
        locality = " ".join(
            filter(None, (recipient["cap"], recipient["city"], recipient["province"]))
        )
        qualification = f"<div>{html.escape(copy['qualification'])}</div>"
    else:
        name, tax_code, address = (
            fields[key] for key in ("Denominazione", "CodFiscale", "INDIRIZZO")
        )
        locality = " ".join(
            value
            for value in (fields["CAP"], fields["CITTA"], fields["PROVINCIA"])
            if value and value != "-"
        )
        qualification = ""
    return (
        f'<div class="recipient">{html.escape(name)}</div>{qualification}'
        f"<p>{html.escape(address)}<br>{html.escape(locality)}</p>"
        f'<div class="kv"><b>Codice fiscale</b><span>{html.escape(tax_code)}</span></div>'
    )


def cumulative_payer_fields(fields, payload):
    if not payload.get("cumulative_id"):
        return fields
    copy = payload["recipient_copy"]
    address = copy["recipient"]
    shipping = " ".join(address[key] for key in ("address", "cap", "city", "province") if address[key])
    return {
        **fields,
        "Denominazione": f"{copy['name']}, {copy['qualification']}",
        "INDIRIZZO": address["address"],
        "CAP": address["cap"],
        "CITTA": address["city"],
        "PROVINCIA": address["province"],
        "INDIRIZZO_SPEDIZIONE": shipping,
        "Qualifica": copy["qualification"],
    }
