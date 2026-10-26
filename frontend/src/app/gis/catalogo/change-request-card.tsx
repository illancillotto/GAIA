import type {
  GisCatalogChangeRequest,
  GisCatalogChangeRequestStatus,
  GisCatalogChangeRequestType,
  GisCatalogLayer,
} from "@/types/gis";

type ChangeRequestNextStatus = Exclude<GisCatalogChangeRequestStatus, "submitted">;

export type PendingConfirmation = {
  title: string;
  description: string;
  consequences: string[];
  confirmLabel: string;
  successMessage: string;
  tone: "primary" | "destructive";
  action: () => Promise<boolean>;
};

const changeRequestTypeLabels: Record<GisCatalogChangeRequestType, string> = {
  attribute_update: "Modifica attributi",
  geometry_update: "Modifica geometria",
  feature_create: "Nuovo elemento",
  feature_delete: "Eliminazione elemento",
};

function prettyJson(value: Record<string, unknown>): string {
  return JSON.stringify(value, null, 2);
}

function changeRequestPayloadLabel(
  changeRequest: GisCatalogChangeRequest,
): string {
  const labels: Record<GisCatalogChangeRequestType, string> = {
    attribute_update: "Diff attributi",
    geometry_update: "Diff geometria",
    feature_create: "Nuova feature",
    feature_delete: "Feature da eliminare",
  };
  return `${labels[changeRequest.change_type]}\n${prettyJson(changeRequest.payload)}`;
}

type ChangeRequestActionsProps = {
  changeRequest: GisCatalogChangeRequest;
  layer: GisCatalogLayer;
  changeRequestBusy: string | null;
  onEdit: (changeRequest: GisCatalogChangeRequest) => void;
  onChangeStatus: (
    changeRequestId: string,
    nextStatus: ChangeRequestNextStatus,
  ) => Promise<boolean>;
  onConfirm: (confirmation: PendingConfirmation) => void;
};

type GisChangeRequestCardProps = ChangeRequestActionsProps & {
  statusLabel: string;
};

function ChangeRequestActions({
  changeRequest,
  layer,
  changeRequestBusy,
  onEdit,
  onChangeStatus,
  onConfirm,
}: ChangeRequestActionsProps) {
  const reviewable =
    changeRequest.status === "submitted" ||
    changeRequest.status === "needs_changes";

  function renderStatusButton(
    nextStatus: ChangeRequestNextStatus,
    label: string,
  ) {
    return (
      <button
        className="btn-secondary"
        type="button"
        disabled={
          changeRequestBusy === `status:${changeRequest.id}:${nextStatus}`
        }
        onClick={() => void onChangeStatus(changeRequest.id, nextStatus)}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {layer.can_edit && reviewable ? (
        <button
          className="btn-secondary"
          type="button"
          onClick={() => onEdit(changeRequest)}
        >
          Modifica richiesta
        </button>
      ) : null}
      {layer.can_approve && reviewable ? (
        <>
          {renderStatusButton("needs_changes", "Richiedi modifiche")}
          {renderStatusButton("approved", "Approva")}
          {renderStatusButton("rejected", "Rigetta richiesta")}
        </>
      ) : null}
      {layer.can_approve && changeRequest.status === "approved" ? (
        <button
          className="btn-secondary"
          type="button"
          disabled={changeRequestBusy === `status:${changeRequest.id}:applied`}
          onClick={() =>
            onConfirm({
              title: "Applicare questa modifica?",
              description: `${changeRequestTypeLabels[changeRequest.change_type]} sulla mappa ${layer.title}.`,
              consequences: [
                "La richiesta passerà allo stato Applicata e l'operazione sarà auditata.",
                "Sui layer con modifica controllata i dati PostGIS possono cambiare; sul Catasto l'apply resta senza scrittura.",
              ],
              confirmLabel: "Conferma applicazione",
              successMessage: `Modifica applicata sulla mappa ${layer.title}.`,
              tone: "destructive",
              action: () => onChangeStatus(changeRequest.id, "applied"),
            })
          }
        >
          Applica richiesta
        </button>
      ) : null}
    </div>
  );
}

export function GisChangeRequestCard({
  changeRequest,
  layer,
  statusLabel,
  changeRequestBusy,
  onEdit,
  onChangeStatus,
  onConfirm,
}: GisChangeRequestCardProps) {
  return (
    <div className="rounded-2xl border border-[#e3eadf] bg-white p-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#EAF3E8] px-2.5 py-1 text-xs font-semibold text-[#1D4E35]">
              {statusLabel}
            </span>
            <span className="rounded-full bg-[#eef3f9] px-2.5 py-1 text-xs font-semibold text-[#315d80]">
              {changeRequestTypeLabels[changeRequest.change_type]}
            </span>
            <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-500">
              {changeRequest.feature_id || "nuova feature"}
            </span>
          </div>
          <p className="mt-3 text-sm font-semibold text-gray-950">
            {changeRequest.justification || "Richiesta senza motivazione"}
          </p>
          <pre className="mt-2 max-h-52 overflow-auto rounded-xl bg-[#17231d] p-3 text-xs text-[#d7eadb]">
            {changeRequestPayloadLabel(changeRequest)}
          </pre>
          {changeRequest.review_notes ? (
            <p className="mt-2 text-xs font-medium text-gray-500">
              Review: {changeRequest.review_notes}
            </p>
          ) : null}
        </div>
        <ChangeRequestActions
          changeRequest={changeRequest}
          layer={layer}
          changeRequestBusy={changeRequestBusy}
          onEdit={onEdit}
          onChangeStatus={onChangeStatus}
          onConfirm={onConfirm}
        />
      </div>
    </div>
  );
}
