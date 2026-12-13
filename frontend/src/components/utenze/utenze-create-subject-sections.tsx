"use client";

import type { CreateSubjectAnprState, CreateSubjectPersonState } from "./use-utenze-create-subject-person-state";
import type {
  CreateSubjectCompanyState,
  CreateSubjectDerivedValues,
  CreateSubjectMetaState,
} from "./use-utenze-create-subject-state";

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

const FIELD_LABEL = "block text-sm font-medium text-gray-700";
const FIELD_LABEL_WIDE = `${FIELD_LABEL} md:col-span-2`;

type CreateSubjectTextFieldProps = {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  maxLength?: number;
  type?: "email";
  placeholder?: string;
  labelClassName?: string;
};

function CreateSubjectTextField({
  label,
  value,
  onValueChange,
  maxLength,
  type,
  placeholder,
  labelClassName = FIELD_LABEL,
}: CreateSubjectTextFieldProps) {
  return (
    <label className={labelClassName}>
      {label}
      <input type={type} className="form-control mt-1" value={value} onChange={(event) => onValueChange(event.target.value)} placeholder={placeholder} maxLength={maxLength} />
    </label>
  );
}

type UtenzeCreateSubjectModalProps = {
  saveError: string | null;
  isSaving: boolean;
  setModalOpen: (open: boolean) => void;
  submit: () => Promise<void>;
  children: React.ReactNode;
};

export function UtenzeCreateSubjectModal({ saveError, isSaving, setModalOpen, submit, children }: UtenzeCreateSubjectModalProps) {
  return (
    <div className="fixed inset-0 z-50 overscroll-contain bg-gray-950/35 backdrop-blur-[1px]">
      {/* Backdrop: separato dal contenuto così clic su card non chiude in bubble verso questo layer */}
      <button aria-label="Chiudi finestra nuovo utente" className="fixed inset-0 z-0" onClick={() => setModalOpen(false)} type="button" />
      <div className="relative z-10 flex min-h-full w-full items-start justify-center overflow-y-auto px-3 py-6 sm:items-center sm:px-4 sm:py-8">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="utenze-create-subject-title"
          className="relative z-[1] my-auto mb-14 grid max-h-[min(88dvh,920px)] w-full max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-3xl border border-[#d9dfd6] bg-white shadow-2xl sm:mb-auto"
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="border-b border-[#edf2ed] px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="section-title" id="utenze-create-subject-title">
                  Nuovo utente
                </p>
                <p className="section-copy mt-1">
                  Campi allineati a <code className="rounded bg-gray-100 px-1 text-xs">ana_subjects</code>,{" "}
                  <code className="rounded bg-gray-100 px-1 text-xs">ana_persons</code> e{" "}
                  <code className="rounded bg-gray-100 px-1 text-xs">ana_companies</code>.
                </p>
              </div>
              <button className="btn-secondary shrink-0" type="button" onClick={() => setModalOpen(false)}>
                Chiudi
              </button>
            </div>
            {saveError ? <p className="mt-3 text-sm text-red-600">{saveError}</p> : null}
          </div>

          <div className="min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
            <div className="space-y-5">{children}</div>
          </div>

          <div className="border-t border-[#edf2ed] bg-white px-5 py-4 sm:px-6">
            <div className="flex flex-wrap justify-end gap-3">
              <button className="btn-secondary" type="button" onClick={() => setModalOpen(false)}>
                Annulla
              </button>
              <button className="btn-primary" onClick={() => void submit()} type="button" disabled={isSaving}>
                {isSaving ? "Salvataggio..." : "Crea utente"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function UtenzeCreateSubjectMetaSection({
  meta,
  anpr,
  derived,
}: {
  meta: CreateSubjectMetaState;
  anpr: CreateSubjectAnprState;
  derived: CreateSubjectDerivedValues;
}) {
  return (
    <FormSection title="Soggetto (ana_subjects)" subtitle="Metadati scheda e collegamento archivio.">
      <FieldGrid>
        <label className="block text-sm font-medium text-gray-700">
          Tipo anagrafica
          <select
            className="form-control mt-1"
            value={meta.createType}
            onChange={(event) => {
              const next = event.target.value as "person" | "company";
              meta.setCreateType(next);
              if (next === "company") {
                anpr.setResolvedAnprId(null);
                anpr.setAnprLookupMessage(null);
                anpr.setAnprLookupLoading(false);
              }
            }}
          >
            <option value="person">Persona fisica</option>
            <option value="company">Persona giuridica</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-gray-700">
          <span>Richiede revisione</span>
          <span className="flex items-center gap-2 font-normal">
            <input type="checkbox" checked={meta.requiresReview} onChange={(e) => meta.setRequiresReview(e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
            Segna la scheda per controllo operatore
          </span>
        </label>
        <CreateSubjectTextField
          labelClassName={FIELD_LABEL_WIDE}
          label="ID esterno sorgente (source_external_id)"
          value={meta.sourceExternalId}
          onValueChange={meta.setSourceExternalId}
          placeholder="Opzionale — es. codice gestionale esterno"
          maxLength={128}
        />
        <p className="rounded-xl border border-[#dfe8df] bg-white px-3 py-2.5 text-xs leading-relaxed text-gray-600 md:col-span-2">
          <span className="font-semibold text-gray-800">Percorso NAS ({`nas_folder_path`}): </span>
          compilato dal backend come{" "}
          <code className="rounded bg-[#f0f4f0] px-1 font-mono text-[11px]">
            {"{UTENZE_NAS_ARCHIVE_ROOT o ANAGRAFICA_NAS_ARCHIVE_ROOT}/{lettera}/{source_name_raw}"}
          </code>
          , allineato alla struttura usata dall&apos;import archivio. Se manca la root in configurazione o lettera/nome cartella non sono validi,
          il percorso resta vuoto e potrà essere valorizzato in seguito (es. job NAS).
        </p>
        <label className="block text-sm font-medium text-gray-700">
          Lettera archivio (derivata)
          <input className="form-control mt-1 bg-gray-50 text-gray-600" value={derived.derivedLetter} readOnly placeholder="Auto" />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Source name raw (generato)
          <input className="form-control mt-1 bg-gray-50 text-gray-600" value={derived.derivedSourceNameRaw} readOnly />
        </label>
        <CreateSubjectTextField
          labelClassName={FIELD_LABEL_WIDE}
          label="Source name raw — override manuale"
          value={meta.sourceNameRawOverride}
          onValueChange={meta.setSourceNameRawOverride}
          placeholder="Lascia vuoto per usare il valore generato sopra"
          maxLength={512}
        />
      </FieldGrid>
    </FormSection>
  );
}

export function UtenzeCreateSubjectPersonSection({ person, anpr }: { person: CreateSubjectPersonState; anpr: CreateSubjectAnprState }) {
  return (
    <FormSection title="Anagrafica base (ana_persons)" subtitle="Dati anagrafici obbligatori e contatti.">
      <FieldGrid>
        <CreateSubjectTextField label="Cognome" value={person.personSurname} onValueChange={person.setPersonSurname} maxLength={255} />
        <CreateSubjectTextField label="Nome" value={person.personName} onValueChange={person.setPersonName} maxLength={255} />
        <label className="block text-sm font-medium text-gray-700 md:col-span-2">
          Codice fiscale
          <input
            className="form-control mt-1"
            value={person.personCf}
            onChange={(event) => {
              const next = event.target.value.toUpperCase();
              person.setPersonCf(next);
              anpr.setResolvedAnprId(null);
              anpr.setAnprLookupMessage(null);
            }}
            maxLength={32}
          />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Data di nascita
          <input className="form-control mt-1" type="date" value={person.personBirthDate} onChange={(event) => person.setPersonBirthDate(event.target.value)} />
        </label>
        <CreateSubjectTextField label="Comune di nascita" value={person.personComuneNascita} onValueChange={person.setPersonComuneNascita} maxLength={255} />
        <CreateSubjectTextField labelClassName={FIELD_LABEL_WIDE} label="Indirizzo di residenza" value={person.personIndirizzo} onValueChange={person.setPersonIndirizzo} maxLength={255} />
        <CreateSubjectTextField label="Comune di residenza" value={person.personComuneResidenza} onValueChange={person.setPersonComuneResidenza} maxLength={255} />
        <CreateSubjectTextField label="CAP" value={person.personCap} onValueChange={person.setPersonCap} maxLength={16} />
        <CreateSubjectTextField label="Email" type="email" value={person.personEmail} onValueChange={person.setPersonEmail} maxLength={255} />
        <CreateSubjectTextField label="Telefono" value={person.personTelefono} onValueChange={person.setPersonTelefono} maxLength={64} />
        <label className="block text-sm font-medium text-gray-700 md:col-span-2">
          Note
          <textarea className="form-control mt-1 min-h-[72px] resize-y" value={person.personNote} onChange={(event) => person.setPersonNote(event.target.value)} rows={3} />
        </label>
      </FieldGrid>
    </FormSection>
  );
}

export function UtenzeCreateSubjectCompanySection({ company }: { company: CreateSubjectCompanyState }) {
  return (
    <FormSection title="Società (ana_companies)" subtitle="Tutti i campi valorizzabili sulla persona giuridica.">
      <FieldGrid>
        <CreateSubjectTextField labelClassName={FIELD_LABEL_WIDE} label="Ragione sociale" value={company.companyName} onValueChange={company.setCompanyName} maxLength={255} />
        <CreateSubjectTextField label="Partita IVA" value={company.companyVat} onValueChange={company.setCompanyVat} maxLength={32} />
        <label className="block text-sm font-medium text-gray-700">
          Codice fiscale società
          <input className="form-control mt-1" value={company.companyCf} onChange={(event) => company.setCompanyCf(event.target.value.toUpperCase())} maxLength={32} />
        </label>
        <CreateSubjectTextField labelClassName={FIELD_LABEL_WIDE} label="Forma giuridica" value={company.companyFormaGiuridica} onValueChange={company.setCompanyFormaGiuridica} maxLength={128} />
        <CreateSubjectTextField labelClassName={FIELD_LABEL_WIDE} label="Sede legale (indirizzo)" value={company.companySedeLegale} onValueChange={company.setCompanySedeLegale} maxLength={255} />
        <CreateSubjectTextField label="Comune sede" value={company.companyComuneSede} onValueChange={company.setCompanyComuneSede} maxLength={255} />
        <CreateSubjectTextField label="CAP" value={company.companyCap} onValueChange={company.setCompanyCap} maxLength={16} />
        <CreateSubjectTextField labelClassName={FIELD_LABEL_WIDE} label="Email / PEC" type="email" value={company.companyEmailPec} onValueChange={company.setCompanyEmailPec} maxLength={255} />
        <CreateSubjectTextField labelClassName={FIELD_LABEL_WIDE} label="Telefono" value={company.companyTelefono} onValueChange={company.setCompanyTelefono} maxLength={64} />
        <label className="block text-sm font-medium text-gray-700 md:col-span-2">
          Note
          <textarea className="form-control mt-1 min-h-[72px] resize-y" value={company.companyNote} onChange={(event) => company.setCompanyNote(event.target.value)} rows={3} />
        </label>
      </FieldGrid>
    </FormSection>
  );
}
