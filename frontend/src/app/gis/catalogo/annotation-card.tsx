import type {
  GisCatalogAnnotation,
  GisCatalogAnnotationStatus,
  GisCatalogLayer,
} from "@/types/gis";

type AnnotationNextStatus = Exclude<GisCatalogAnnotationStatus, "open">;

type GisAnnotationCardProps = {
  annotation: GisCatalogAnnotation;
  layer: GisCatalogLayer;
  statusLabel: string;
  annotationBusy: string | null;
  onEdit: (annotation: GisCatalogAnnotation) => void;
  onChangeStatus: (
    layer: GisCatalogLayer,
    annotationId: string,
    nextStatus: AnnotationNextStatus,
  ) => Promise<void>;
};

export function GisAnnotationCard({
  annotation,
  layer,
  statusLabel,
  annotationBusy,
  onEdit,
  onChangeStatus,
}: GisAnnotationCardProps) {
  const isActive =
    annotation.status !== "closed" && annotation.status !== "rejected";

  function renderStatusButton(nextStatus: AnnotationNextStatus, label: string) {
    return (
      <button
        className="btn-secondary"
        type="button"
        disabled={annotationBusy === `status:${annotation.id}:${nextStatus}`}
        onClick={() => void onChangeStatus(layer, annotation.id, nextStatus)}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-[#edf2ee] bg-[#fbfdfb] p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#EAF3E8] px-2.5 py-1 text-xs font-semibold text-[#1D4E35]">
              {statusLabel}
            </span>
            <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-500">
              {annotation.feature_id || "feature non associata"}
            </span>
          </div>
          <p className="mt-3 text-sm font-semibold text-gray-950">
            {annotation.title}
          </p>
          <p className="mt-1 text-sm text-gray-600">{annotation.body}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {layer.can_annotate && isActive ? (
            <>
              <button
                className="btn-secondary"
                type="button"
                onClick={() => onEdit(annotation)}
              >
                Modifica
              </button>
              {renderStatusButton("in_review", "In revisione")}
            </>
          ) : null}
          {layer.can_approve && isActive ? (
            <>
              {renderStatusButton("closed", "Chiudi")}
              {renderStatusButton("rejected", "Rigetta")}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
