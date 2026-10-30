import type { ComponentType, SVGProps } from "react";

// Selectable card of the archive view switcher: the active view is highlighted and its click is a no-op.
export function ElaborazioneArchiveViewOption({
  active,
  description,
  icon: Icon,
  onOpen,
  title,
}: {
  active: boolean;
  description: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  onOpen: () => void;
  title: string;
}) {
  return (
    <button
      className={`rounded-[24px] border p-5 text-left transition ${active ? "border-[#1D4E35] bg-[#eef6f0] shadow-sm" : "border-gray-200 bg-white hover:border-gray-300"}`}
      onClick={() => (active ? undefined : onOpen())}
      type="button"
    >
      <div className="flex items-center gap-3">
        <div className={`rounded-2xl p-3 ${active ? "bg-[#1D4E35] text-white" : "bg-gray-100 text-gray-700"}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-base font-semibold text-gray-900">{title}</p>
          <p className="mt-1 text-sm leading-6 text-gray-600">{description}</p>
        </div>
      </div>
    </button>
  );
}
