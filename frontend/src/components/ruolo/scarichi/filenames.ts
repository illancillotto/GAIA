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

/** scarichi_<tax code>_<name>.pdf: the PDF of one notice. */
export function noticePdfName(notice: Pick<ScarichiNotice, "tax_code" | "name">): string {
  return `${joined("scarichi", fileComponent(notice.tax_code), holderName(notice.name))}.pdf`;
}

/** avviso_<number or BOZZA>_<tax code>_<name>.zip, as ``downloads.archive_name()``. */
export function noticeZipName(notice: Pick<ScarichiNotice, "notice_number" | "tax_code" | "name">): string {
  return `${joined("avviso", fileComponent(notice.notice_number ?? "BOZZA"), fileComponent(notice.tax_code), holderName(notice.name))}.zip`;
}
