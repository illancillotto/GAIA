import type { ScarichiNotice } from "@/types/ruolo-scarichi";

/** Longest payer name in a file name, as ``downloads.NAME_MAX`` on the server. */
const NAME_MAX = 40;

/**
 * Safe ASCII for file names, as ``component()`` of the server
 * (``communications/notice_attachment_name.py``): accents dropped, every run of other
 * characters turned into one "_", none at the ends.
 */
export function fileComponent(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKD").replace(/[\u0080-￿]/g, "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "");
}

/** The payer's name for a file name, cut as ``downloads.holder()`` does. */
export function holderName(name: string | null | undefined): string {
  return fileComponent(name).slice(0, NAME_MAX).replace(/_$/, "");
}

function joined(...values: string[]): string {
  return values.filter(Boolean).join("_");
}

type Named = Pick<ScarichiNotice, "tax_code" | "name" | "copy_of_id" | "recipient_tax_code">;

/** A recipient copy repeats the number: its recipient's code tells it apart, as ``downloads._copy()``. */
function copyRecipient(notice: Named): string {
  return notice.copy_of_id ? fileComponent(notice.recipient_tax_code) : "";
}

/** scarichi_<tax code>_<name>[_<copy recipient>].pdf: the PDF of one notice. */
export function noticePdfName(notice: Named): string {
  return `${joined("scarichi", fileComponent(notice.tax_code), holderName(notice.name), copyRecipient(notice))}.pdf`;
}

/** avviso_<number or BOZZA>_<tax code>_<name>[_<copy recipient>].zip, as ``downloads.archive_name()``. */
export function noticeZipName(notice: Named & Pick<ScarichiNotice, "notice_number">): string {
  return `${joined("avviso", fileComponent(notice.notice_number ?? "BOZZA"), fileComponent(notice.tax_code), holderName(notice.name), copyRecipient(notice))}.zip`;
}
