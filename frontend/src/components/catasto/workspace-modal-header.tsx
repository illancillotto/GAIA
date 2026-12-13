type CatastoWorkspaceModalHeaderProps = {
  title: string;
  description?: string | null;
  onBack: () => void;
  onClose: () => void;
};

export function CatastoWorkspaceModalHeader({ title, description, onBack, onClose }: CatastoWorkspaceModalHeaderProps) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-gray-100 bg-white px-6 py-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Workspace rapido</p>
        <h2 className="mt-2 text-2xl font-semibold text-gray-900">{title}</h2>
        <p className="mt-1 text-sm text-gray-500">
          {description ?? "Flusso aperto in modale per non perdere il contesto della dashboard."}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button className="btn-secondary" type="button" onClick={onBack}>
          Indietro
        </button>
        <button className="btn-secondary" type="button" onClick={onClose}>
          Chiudi
        </button>
      </div>
    </div>
  );
}
