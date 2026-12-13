import { CatastoDistrettoPreviewContent } from "@/components/catasto/distretti/distretto-preview-content";

type CatastoWorkspaceModalDistrettoPreviewProps = {
  open: boolean;
  href: string | null;
  title: string;
};

function resolveDistrettoPreviewPayload(
  href: string | null,
  title: string,
): { distrettoId: string; numDistretto: string | null; anno: number | null } | null {
  if (!href) {
    return null;
  }

  const [pathPart, queryString = ""] = href.split("?");
  const match = pathPart.match(/^\/catasto\/distretti\/([^/?#]+)$/);
  if (!match) {
    return null;
  }

  const titleMatch = title.match(/Distretto\s+(.+)$/i);
  const params = new URLSearchParams(queryString);
  const annoValue = params.get("anno");
  const parsedAnno = annoValue ? Number(annoValue) : null;

  return {
    distrettoId: match[1],
    numDistretto: titleMatch?.[1]?.trim() ?? null,
    anno: Number.isFinite(parsedAnno) ? parsedAnno : null,
  };
}

export function CatastoWorkspaceModalDistrettoPreview({ open, href, title }: CatastoWorkspaceModalDistrettoPreviewProps) {
  const distrettoPreview = resolveDistrettoPreviewPayload(href, title);
  if (!distrettoPreview) {
    return null;
  }

  return (
    <div className="mb-5">
      <CatastoDistrettoPreviewContent
        open={open}
        distrettoId={distrettoPreview.distrettoId}
        numDistretto={distrettoPreview.numDistretto}
        anno={distrettoPreview.anno}
      />
    </div>
  );
}
