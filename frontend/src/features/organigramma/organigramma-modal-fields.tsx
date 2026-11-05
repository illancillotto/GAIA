import type { Dispatch, SetStateAction } from "react";
import { OverrideField } from "@/features/organigramma/organigramma-override-form";
import { ORGANIGRAMMA_FORM_INPUT_CLS } from "@/features/organigramma/organigramma-form-modal";
import { TYPE_FILTERS } from "@/features/organigramma/organigramma-config";
import type { ApplicationUser, OrgOverrideScope, OrgUnitTreeNode, OrgUnitType } from "@/types/api";

export const SCOPE_LABEL: Record<OrgOverrideScope, string> = { read: "Lettura", approve: "Approvazione", full: "Completo" };

type CreateUnitFormFieldsProps = {
  units: OrgUnitTreeNode[];
  unassignedUsers: ApplicationUser[];
  nome: string;
  setNome: Dispatch<SetStateAction<string>>;
  tipo: OrgUnitType;
  setTipo: Dispatch<SetStateAction<OrgUnitType>>;
  parentId: string;
  setParentId: Dispatch<SetStateAction<string>>;
  responsibleUserId: string;
  setResponsibleUserId: Dispatch<SetStateAction<string>>;
};

export function CreateUnitFormFields({
  units,
  unassignedUsers,
  nome,
  setNome,
  tipo,
  setTipo,
  parentId,
  setParentId,
  responsibleUserId,
  setResponsibleUserId,
}: CreateUnitFormFieldsProps) {
  return (
    <>
      <OverrideField label="Nome">
        <input className={ORGANIGRAMMA_FORM_INPUT_CLS} value={nome} onChange={(event) => setNome(event.target.value)} placeholder="Es. Settore Manutenzione Sud" />
      </OverrideField>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <OverrideField label="Tipo">
          <select className={ORGANIGRAMMA_FORM_INPUT_CLS} value={tipo} onChange={(event) => setTipo(event.target.value as OrgUnitType)}>
            {TYPE_FILTERS.filter((item) => item.value !== "all").map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </OverrideField>
        <OverrideField label="Unità padre">
          <select className={ORGANIGRAMMA_FORM_INPUT_CLS} value={parentId} onChange={(event) => setParentId(event.target.value)}>
            <option value="">Radice</option>
            {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.nome}</option>)}
          </select>
        </OverrideField>
      </div>
      {tipo === "settore" ? (
        <div className="rounded-xl border border-[#d6dfef] bg-[#f7f9fd] px-3 py-2 text-[12px] text-[#2f5da8]">
          I nuovi settori sono pensati per essere agganciati a una direzione o a un distretto. Seleziona il padre corretto per generare subito il sotto-albero operativo.
        </div>
      ) : null}
      <OverrideField label="Responsabile iniziale">
        <select className={ORGANIGRAMMA_FORM_INPUT_CLS} value={responsibleUserId} onChange={(event) => setResponsibleUserId(event.target.value)}>
          <option value="">Nessuno</option>
          {unassignedUsers.map((user) => (
            <option key={user.id} value={user.id}>{user.full_name ?? user.username}</option>
          ))}
        </select>
      </OverrideField>
    </>
  );
}

type AddOverrideFormFieldsProps = {
  users: ApplicationUser[];
  units: OrgUnitTreeNode[];
  viewerUserId: number | "";
  setViewerUserId: Dispatch<SetStateAction<number | "">>;
  targetType: "user" | "org_unit";
  setTargetType: Dispatch<SetStateAction<"user" | "org_unit">>;
  targetOrgUnitId: string;
  setTargetOrgUnitId: Dispatch<SetStateAction<string>>;
  targetUserId: number | "";
  setTargetUserId: Dispatch<SetStateAction<number | "">>;
  scope: OrgOverrideScope;
  setScope: Dispatch<SetStateAction<OrgOverrideScope>>;
  motivo: string;
  setMotivo: Dispatch<SetStateAction<string>>;
  validFrom: string;
  setValidFrom: Dispatch<SetStateAction<string>>;
  validTo: string;
  setValidTo: Dispatch<SetStateAction<string>>;
};

export function AddOverrideFormFields({
  users,
  units,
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
}: AddOverrideFormFieldsProps) {
  const userOptions = users.map((u) => <option key={u.id} value={u.id}>{u.full_name ?? u.username}</option>);

  return (
    <>
      <OverrideField label="Viewer (utente)">
        <select className={ORGANIGRAMMA_FORM_INPUT_CLS} value={viewerUserId} onChange={(e) => setViewerUserId(Number(e.target.value))}>
          {userOptions}
        </select>
      </OverrideField>
      <div className="grid grid-cols-2 gap-3">
        <OverrideField label="Tipo target">
          <select className={ORGANIGRAMMA_FORM_INPUT_CLS} value={targetType} onChange={(e) => setTargetType(e.target.value as "user" | "org_unit")}>
            <option value="org_unit">Unità organizzativa</option>
            <option value="user">Utente</option>
          </select>
        </OverrideField>
        <OverrideField label="Scope">
          <select className={ORGANIGRAMMA_FORM_INPUT_CLS} value={scope} onChange={(e) => setScope(e.target.value as OrgOverrideScope)}>
            {Object.entries(SCOPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </OverrideField>
      </div>
      <OverrideField label="Target">
        {targetType === "org_unit" ? (
          <select className={ORGANIGRAMMA_FORM_INPUT_CLS} value={targetOrgUnitId} onChange={(e) => setTargetOrgUnitId(e.target.value)}>
            {units.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        ) : (
          <select className={ORGANIGRAMMA_FORM_INPUT_CLS} value={targetUserId} onChange={(e) => setTargetUserId(Number(e.target.value))}>
            {userOptions}
          </select>
        )}
      </OverrideField>
      <OverrideField label="Motivo">
        <input className={ORGANIGRAMMA_FORM_INPUT_CLS} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Es. Sostituzione ferie" />
      </OverrideField>
      <div className="grid grid-cols-2 gap-3">
        <OverrideField label="Valido da">
          <input type="date" className={ORGANIGRAMMA_FORM_INPUT_CLS} value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
        </OverrideField>
        <OverrideField label="Valido fino a">
          <input type="date" className={ORGANIGRAMMA_FORM_INPUT_CLS} value={validTo} onChange={(e) => setValidTo(e.target.value)} />
        </OverrideField>
      </div>
    </>
  );
}
