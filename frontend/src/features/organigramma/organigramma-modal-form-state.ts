import { useEffect, useMemo, useState } from "react";
import { isInvalidSectorParent } from "@/features/organigramma/organigramma-assignment";
import { dateInputToIso } from "@/features/organigramma/organigramma-override-form";
import { errorMessageOr } from "@/lib/presentation";
import type {
  ApplicationUser,
  OrgOverrideScope,
  OrgUnitCreateInput,
  OrgUnitTreeNode,
  OrgUnitType,
  OrgVisibilityOverrideCreateInput,
} from "@/types/api";

export function useCreateUnitForm(
  units: OrgUnitTreeNode[],
  defaultParentId: string | null,
  defaultType: OrgUnitType,
  onCreate: (payload: OrgUnitCreateInput, responsibleUserId: number | null) => Promise<void>,
) {
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<OrgUnitType>(defaultType);
  const [parentId, setParentId] = useState<string | "">(defaultParentId ?? "");
  const [responsibleUserId, setResponsibleUserId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const parentUnit = useMemo(
    () => (parentId ? units.find((unit) => unit.id === parentId) : null),
    [parentId, units],
  );

  useEffect(() => {
    setTipo(defaultType);
  }, [defaultType]);

  useEffect(() => {
    setParentId(defaultParentId ?? "");
  }, [defaultParentId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!nome.trim()) {
      setErr("Inserisci il nome della nuova unità.");
      return;
    }
    if (isInvalidSectorParent(tipo, parentUnit?.tipo)) {
      setErr("Un settore non può essere creato sotto un reparto o una squadra.");
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      await onCreate(
        {
          nome: nome.trim(),
          tipo,
          parent_id: parentId || null,
          source: "manuale",
          is_active: true,
        },
        responsibleUserId === "" ? null : Number(responsibleUserId),
      );
    } catch (error) {
      setErr(errorMessageOr(error, "Errore di creazione"));
      setSaving(false);
    }
  }

  return {
    nome,
    setNome,
    tipo,
    setTipo,
    parentId,
    setParentId,
    responsibleUserId,
    setResponsibleUserId,
    saving,
    err,
    submit,
  };
}

export function useAddOverrideForm(
  users: ApplicationUser[],
  units: OrgUnitTreeNode[],
  onCreate: (payload: OrgVisibilityOverrideCreateInput) => Promise<void>,
) {
  const firstUserId = users[0]?.id ?? "";
  const [viewerUserId, setViewerUserId] = useState<number | "">(firstUserId);
  const [targetType, setTargetType] = useState<"user" | "org_unit">("org_unit");
  const [targetOrgUnitId, setTargetOrgUnitId] = useState<string>(units[0]?.id ?? "");
  const [targetUserId, setTargetUserId] = useState<number | "">(firstUserId);
  const [scope, setScope] = useState<OrgOverrideScope>("read");
  const [motivo, setMotivo] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (viewerUserId === "") return;
    setSaving(true);
    setErr(null);
    try {
      await onCreate({
        viewer_user_id: Number(viewerUserId),
        target_type: targetType,
        ...(targetType === "org_unit"
          ? { target_org_unit_id: targetOrgUnitId, target_user_id: null }
          : { target_org_unit_id: null, target_user_id: Number(targetUserId) }),
        scope,
        motivo: motivo || null,
        valid_from: dateInputToIso(validFrom),
        valid_to: dateInputToIso(validTo),
      });
    } catch (error) {
      setErr(errorMessageOr(error, "Errore"));
      setSaving(false);
    }
  }

  return {
    viewerUserId,
    setViewerUserId,
    targetType,
    setTargetType,
    targetOrgUnitId,
    setTargetOrgUnitId,
    targetUserId,
    setTargetUserId,
    scope,
    setScope,
    motivo,
    setMotivo,
    validFrom,
    setValidFrom,
    validTo,
    setValidTo,
    saving,
    err,
    submit,
  };
}
