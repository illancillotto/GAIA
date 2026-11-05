import type { FormEvent, ReactNode } from "react";

export const ORGANIGRAMMA_FORM_INPUT_CLS = "w-full rounded-xl border border-[#e6ebe5] bg-[#fbfcfa] px-3 py-2 text-[13px] outline-none focus:border-[#1D9E75] focus:ring-2 focus:ring-[#1D9E75]/30";

export type OrganigrammaFormModalTone = {
  width: string;
  border: string;
  badge: string;
  titleSize: string;
  titleColor: string;
  submit: string;
  submitHover: string;
};

export const CREATE_UNIT_MODAL_TONE: OrganigrammaFormModalTone = {
  width: "max-w-lg",
  border: "border-[#bcd9bf]",
  badge: "bg-[#edf5f0] text-[#1D4E35]",
  titleSize: "text-[18px]",
  titleColor: "text-[#1D4E35]",
  submit: "bg-[#1D4E35]",
  submitHover: "hover:bg-[#163d29]",
};

export const ADD_OVERRIDE_MODAL_TONE: OrganigrammaFormModalTone = {
  width: "max-w-md",
  border: "border-[#ecd6ac]",
  badge: "bg-[#fdebd0] text-[#b45309]",
  titleSize: "text-[16px]",
  titleColor: "text-[#7c3d06]",
  submit: "bg-[#b45309]",
  submitHover: "hover:bg-[#9a4708]",
};

export function OrganigrammaFormModal({
  tone,
  icon,
  title,
  err,
  saving,
  savingLabel,
  submitLabel,
  onClose,
  onSubmit,
  children,
}: {
  tone: OrganigrammaFormModalTone;
  icon: ReactNode;
  title: string;
  err: string | null;
  saving: boolean;
  savingLabel: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (event: FormEvent) => Promise<void>;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#051b12]/40 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative w-full ${tone.width} rounded-2xl border ${tone.border} bg-white p-5 shadow-[0_24px_70px_rgba(15,23,42,0.25)]`}>
        <div className="flex items-center gap-2">
          <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tone.badge}`}>{icon}</span>
          <h3 className={`font-serif ${tone.titleSize} font-semibold ${tone.titleColor}`}>{title}</h3>
        </div>
        <form className="mt-4 flex flex-col gap-3" onSubmit={onSubmit}>
          {children}
          {err ? <p className="text-[12px] text-[#ba1a1a]">{err}</p> : null}
          <div className="mt-1 flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-[#e6ebe5] px-3.5 py-2 text-[12.5px] font-medium text-[#3a4a3f] hover:bg-[#f5f9f4]">Annulla</button>
            <button type="submit" disabled={saving} className={`rounded-xl ${tone.submit} px-3.5 py-2 text-[12.5px] font-semibold text-white ${tone.submitHover} disabled:opacity-60`}>
              {saving ? savingLabel : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
