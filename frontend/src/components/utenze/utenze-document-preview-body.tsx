import Image from "next/image";

import type { DocumentPreviewKind } from "@/lib/document-preview";

// Body of the Utenze document preview overlay, shared by the subject detail page
// and UtenzeSubjectsSection. Each caller keeps its own loader, header, dialog
// wrapper and focus handling; this component only renders the loaded content.

export type SpreadsheetPreviewSheet = { name: string; rows: string[][] };

type UrlPreviewProps = { filename: string; url: string };
type ContentPreviewProps = { html: string | null; sheets: SpreadsheetPreviewSheet[]; text: string | null };

type UtenzeDocumentPreviewBodyProps = ContentPreviewProps & {
  filename: string;
  url: string | null;
  kind: DocumentPreviewKind;
  isLoading: boolean;
  error: string | null;
};

function PdfPreview({ filename, url }: UrlPreviewProps) {
  return <iframe className="h-full min-h-[70vh] w-full rounded-xl border border-gray-200" src={url} title={filename} />;
}

function ImagePreview({ filename, url }: UrlPreviewProps) {
  return (
    <div className="flex h-full min-h-[70vh] items-center justify-center overflow-auto rounded-xl border border-gray-200 bg-gray-50 p-4">
      <Image
        src={url}
        alt={filename}
        width={1600}
        height={1200}
        unoptimized
        className="max-h-full max-w-full rounded-lg object-contain"
      />
    </div>
  );
}

function DownloadPreview({ filename, url }: UrlPreviewProps) {
  return (
    <div className="flex h-full min-h-[70vh] items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50 p-6 text-center">
      <div>
        <p className="text-sm font-medium text-gray-900">Anteprima inline non disponibile per questo formato.</p>
        <a className="btn-primary mt-4 inline-flex" href={url} download={filename}>
          Scarica documento
        </a>
      </div>
    </div>
  );
}

function DocxPreview({ html }: ContentPreviewProps) {
  return (
    <div className="h-full min-h-[70vh] overflow-auto rounded-xl border border-gray-200 bg-white p-6">
      {html ? (
        <div className="prose prose-sm max-w-none text-gray-700" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p className="text-sm text-gray-500">Nessun contenuto leggibile disponibile per questo file DOCX.</p>
      )}
    </div>
  );
}

function SpreadsheetSheetPreview({ sheet }: { sheet: SpreadsheetPreviewSheet }) {
  return (
    <section>
      <p className="mb-3 text-sm font-medium text-gray-900">{sheet.name}</p>
      {sheet.rows.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-gray-100">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <tbody className="divide-y divide-gray-100 bg-white">
              {sheet.rows.map((row, rowIndex) => (
                <tr key={`${sheet.name}-${rowIndex}`}>
                  {row.map((cell, cellIndex) => (
                    <td key={`${sheet.name}-${rowIndex}-${cellIndex}`} className="px-3 py-2 align-top text-gray-700">
                      {cell || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-gray-500">Foglio senza celle valorizzate.</p>
      )}
    </section>
  );
}

function SpreadsheetPreview({ sheets }: ContentPreviewProps) {
  return (
    <div className="h-full min-h-[70vh] overflow-auto rounded-xl border border-gray-200 bg-white p-4">
      <div className="space-y-6">
        {sheets.length > 0 ? sheets.map((sheet) => <SpreadsheetSheetPreview key={sheet.name} sheet={sheet} />) : (
          <p className="text-sm text-gray-500">Nessun dato tabellare leggibile disponibile per questo file.</p>
        )}
      </div>
    </div>
  );
}

function TextPreview({ text }: ContentPreviewProps) {
  return (
    <div className="h-full min-h-[70vh] overflow-auto rounded-xl border border-gray-200 bg-white p-6">
      <pre className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-700">{text || "File di testo vuoto."}</pre>
    </div>
  );
}

// Kinds rendered from the object URL show nothing until the URL exists.
const URL_PREVIEWS = { pdf: PdfPreview, image: ImagePreview, download: DownloadPreview };
const CONTENT_PREVIEWS = { docx: DocxPreview, spreadsheet: SpreadsheetPreview, text: TextPreview };

function LoadedPreview({ filename, url, kind, ...content }: Omit<UtenzeDocumentPreviewBodyProps, "isLoading" | "error">) {
  if (kind === "pdf" || kind === "image" || kind === "download") {
    const UrlPreview = URL_PREVIEWS[kind];
    return url ? <UrlPreview filename={filename} url={url} /> : null;
  }
  const ContentPreview = CONTENT_PREVIEWS[kind];
  return <ContentPreview {...content} />;
}

export function UtenzeDocumentPreviewBody({ isLoading, error, ...loaded }: UtenzeDocumentPreviewBodyProps) {
  return (
    <div className="flex-1 overflow-hidden px-6 py-4">
      {isLoading ? <p className="text-sm text-gray-500">Caricamento anteprima...</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {!isLoading && !error ? <LoadedPreview {...loaded} /> : null}
    </div>
  );
}
