import type { ParticellaPopupRuoloItem } from "@/types/gis";

type RuoloItemHeaderProps = Pick<ParticellaPopupRuoloItem, "subalterno" | "coltura" | "anno_tributario">;

/** Header (Sub, coltura, Anno) shared by the role items of the DUI and parcel popups. */
export function RuoloItemHeader({ subalterno, coltura, anno_tributario }: RuoloItemHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="font-semibold text-slate-800">
        {subalterno ? `Sub ${subalterno}` : "Sub ND"}
        {coltura ? ` · ${coltura}` : ""}
      </div>
      <div className="text-[11px] font-medium text-slate-500">Anno {anno_tributario}</div>
    </div>
  );
}

type PopupFiscalButtonProps = {
  label: string;
  value: string;
  busy: boolean;
  onOpen: () => Promise<void>;
};

/** Owner fiscal identifier (CF or P.IVA) that opens the GAIA subject from the parcel popup. */
export function PopupFiscalButton({ label, value, busy, onOpen }: PopupFiscalButtonProps) {
  return (
    <span>
      {label}{" "}
      <button
        type="button"
        onClick={() => void onOpen()}
        disabled={busy}
        className="font-mono font-semibold text-slate-800 underline underline-offset-2 disabled:cursor-wait disabled:no-underline disabled:opacity-70"
      >
        {busy ? "Apertura..." : value}
      </button>
    </span>
  );
}
