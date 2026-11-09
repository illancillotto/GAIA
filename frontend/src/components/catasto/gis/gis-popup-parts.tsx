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

type RuoloAmountsGridProps = { manut: string; irrig: string; ist: string };

/** Maintenance, irrigation and instruction amounts shared by the DUI and parcel role summaries. */
export function RuoloAmountsGrid({ manut, irrig, ist }: RuoloAmountsGridProps) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-1.5 text-[11px] text-emerald-950">
      <div className="rounded-lg bg-white/75 px-2 py-1.5">
        <div className="text-[9px] font-semibold uppercase tracking-widest text-emerald-600">Manut.</div>
        <div className="mt-0.5 font-semibold">{manut}</div>
      </div>
      <div className="rounded-lg bg-white/75 px-2 py-1.5">
        <div className="text-[9px] font-semibold uppercase tracking-widest text-emerald-600">Irrig.</div>
        <div className="mt-0.5 font-semibold">{irrig}</div>
      </div>
      <div className="rounded-lg bg-white/75 px-2 py-1.5">
        <div className="text-[9px] font-semibold uppercase tracking-widest text-emerald-600">Istr.</div>
        <div className="mt-0.5 font-semibold">{ist}</div>
      </div>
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
