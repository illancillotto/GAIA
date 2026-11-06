import type { ReactNode } from "react";
import type { SchemaBoardProps } from "@/features/organigramma/organigramma-workspace";
import { cn } from "@/lib/cn";

type SchemaSegmentButtonProps = {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
};

export function SchemaSegmentButton({ active, onClick, children }: SchemaSegmentButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("rounded-lg px-2 py-1 text-[12px] font-semibold hover:bg-[#eef3fb]", active ? "bg-[#eef3fb] text-[#2f5da8]" : "text-[#5c6d82]")}
    >
      {children}
    </button>
  );
}

type SchemaToolbarButtonProps = {
  onClick: () => void;
  title?: string;
  children: ReactNode;
};

function SchemaToolbarButton({ onClick, title, children }: SchemaToolbarButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg px-2 py-1 text-[12px] font-semibold text-[#2f5da8] hover:bg-[#eef3fb]"
      title={title}
    >
      {children}
    </button>
  );
}

export function SchemaBoardLayoutControls({
  canModifyStructure,
  canvasMode,
  orientation,
  onApplyVerticalLayout,
  onApplyHorizontalLayout,
  onCompactVisibleArea,
  onZoomOut,
  onFit,
  onZoomIn,
  scale,
  snapToGrid,
  onToggleSnapToGrid,
  editEnabled,
  onToggleEdit,
}: SchemaBoardProps) {
  const canEditFreeCanvas = canModifyStructure && canvasMode === "free";

  return (
    <>
      <div className="ml-2 flex items-center gap-1 rounded-xl border border-[#d6dfef] bg-white p-1">
        {canModifyStructure ? (
          <>
            <SchemaSegmentButton active={orientation === "vertical"} onClick={onApplyVerticalLayout}>
              Verticale
            </SchemaSegmentButton>
            <SchemaSegmentButton active={orientation === "horizontal"} onClick={onApplyHorizontalLayout}>
              Orizzontale
            </SchemaSegmentButton>
          </>
        ) : null}
        {canEditFreeCanvas ? (
          <SchemaToolbarButton onClick={onCompactVisibleArea} title="Ricompone solo i blocchi attualmente visibili">
            Compatta
          </SchemaToolbarButton>
        ) : null}
        <SchemaToolbarButton onClick={onZoomOut}>-</SchemaToolbarButton>
        <SchemaToolbarButton onClick={onFit}>Fit</SchemaToolbarButton>
        <SchemaToolbarButton onClick={onZoomIn}>+</SchemaToolbarButton>
        <span className="px-2 text-[11.5px] text-[#5c6d82]">{Math.round(scale * 100)}%</span>
      </div>
      {canEditFreeCanvas ? (
        <>
          <label className="inline-flex items-center gap-2 rounded-xl border border-[#d6dfef] bg-white px-3 py-2 text-[12px] font-medium text-[#2f5da8]">
            <input type="checkbox" checked={snapToGrid} onChange={(event) => onToggleSnapToGrid(event.target.checked)} />
            Snap griglia
          </label>
          <label className="ml-2 inline-flex items-center gap-2 rounded-xl border border-[#e7c89a] bg-white px-3 py-2 text-[12px] font-medium text-[#7c3d06]">
            <input type="checkbox" checked={editEnabled} onChange={(event) => onToggleEdit(event.target.checked)} />
            Abilita modifica
          </label>
        </>
      ) : null}
    </>
  );
}
