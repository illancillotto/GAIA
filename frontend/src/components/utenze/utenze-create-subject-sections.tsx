"use client";

export function normalizeCfForAnpr(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

const ANPR_STATO_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Non impostato" },
  { value: "alive", label: "Presente / vivente" },
  { value: "deceased", label: "Decesso" },
  { value: "not_found_anpr", label: "Non trovato ANPR" },
  { value: "cancelled_anpr", label: "Annullato ANPR" },
  { value: "error", label: "Errore verifica" },
  { value: "unknown", label: "Non noto" },
];

export function FormSection({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#dfe8df] bg-[#f9fbf9] px-4 py-4">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#6B8A78]">{title}</p>
      <p className="mt-1 text-xs text-gray-500">{subtitle}</p>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function FieldGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 md:grid-cols-2">{children}</div>;
}

type UtenzeCreateSubjectAnprSectionProps = {
  personCf: string;
  isSaving: boolean;
  resolvedAnprId: string | null;
  anprLookupMessage: string | null;
  anprLookupLoading: boolean;
  onLookup: () => Promise<void>;
  personStatoAnpr: string;
  setPersonStatoAnpr: (value: string) => void;
  personDataDecesso: string;
  setPersonDataDecesso: (value: string) => void;
  personLuogoDecesso: string;
  setPersonLuogoDecesso: (value: string) => void;
};

export function UtenzeCreateSubjectAnprSection({
  personCf,
  isSaving,
  resolvedAnprId,
  anprLookupMessage,
  anprLookupLoading,
  onLookup,
  personStatoAnpr,
  setPersonStatoAnpr,
  personDataDecesso,
  setPersonDataDecesso,
  personLuogoDecesso,
  setPersonLuogoDecesso,
}: UtenzeCreateSubjectAnprSectionProps) {
  return (
    <FormSection
      title="ANPR e stato di vita"
      subtitle="«Recupera dati» interroga PDND su questo codice fiscale e salva l&apos;id soggetto in automatico alla creazione. Richiede ruolo reviewer/admin/super_admin. Stato, data decesso e luogo restano modificabili a mano se serve."
    >
      <FieldGrid>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <button
            className="btn-secondary shrink-0"
            disabled={
              anprLookupLoading || isSaving || normalizeCfForAnpr(personCf).length < 14
            }
            type="button"
            onClick={() => void onLookup()}
          >
            {anprLookupLoading ? "Recupero in corso…" : "Recupera dati"}
          </button>
          {resolvedAnprId ? (
            <span className="text-xs text-gray-600">
              Id soggetto ANPR acquisito: <span className="font-mono text-gray-900">{resolvedAnprId}</span>
            </span>
          ) : (
            <span className="text-xs text-gray-500">L&apos;id ANPR non è editabile: viene valorizzato solo dal recupero o lasciato vuoto.</span>
          )}
        </div>
        {anprLookupMessage ? (
          <p className="rounded-lg border border-[#dfe8df] bg-white px-3 py-2 text-xs text-gray-700 md:col-span-2">
            {anprLookupMessage}
          </p>
        ) : null}
        <label className="block text-sm font-medium text-gray-700 md:col-span-2">
          Stato ANPR (stato_anpr)
          <select className="form-control mt-1" value={personStatoAnpr} onChange={(event) => setPersonStatoAnpr(event.target.value)}>
            {ANPR_STATO_OPTIONS.map((opt, idx) => (
              <option key={`${idx}-${opt.value}`} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Data decesso
          <input className="form-control mt-1" type="date" value={personDataDecesso} onChange={(event) => setPersonDataDecesso(event.target.value)} />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Comune decesso / luogo
          <input className="form-control mt-1" value={personLuogoDecesso} onChange={(event) => setPersonLuogoDecesso(event.target.value)} maxLength={100} />
        </label>
      </FieldGrid>
    </FormSection>
  );
}
