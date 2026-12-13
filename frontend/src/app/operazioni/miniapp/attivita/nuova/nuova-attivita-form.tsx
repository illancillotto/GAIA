import Link from "next/link";

import type { CatalogItem } from "@/app/operazioni/miniapp/attivita/nuova/use-nuova-attivita-form";
import { type LookupItem, LookupSelect } from "@/app/operazioni/miniapp/segnalazioni/nuova/lookup-select";

type NuovaAttivitaFormProps = {
  catalog: CatalogItem[];
  teams: LookupItem[];
  vehicles: LookupItem[];
  activityCatalogId: string;
  setActivityCatalogId: (value: string) => void;
  teamId: string;
  setTeamId: (value: string) => void;
  vehicleId: string;
  setVehicleId: (value: string) => void;
  textNote: string;
  setTextNote: (value: string) => void;
  isSubmitting: boolean;
  feedback: string | null;
  error: string | null;
  submitLabel: string;
  handleSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
};

export function NuovaAttivitaForm({
  catalog,
  teams,
  vehicles,
  activityCatalogId,
  setActivityCatalogId,
  teamId,
  setTeamId,
  vehicleId,
  setVehicleId,
  textNote,
  setTextNote,
  isSubmitting,
  feedback,
  error,
  submitLabel,
  handleSubmit,
}: NuovaAttivitaFormProps) {
  return (
    <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
      <label className="block">
        <span className="label-caption">Attività</span>
        <select className="form-control mt-2" value={activityCatalogId} onChange={(event) => setActivityCatalogId(event.target.value)}>
          <option value="">Seleziona attività</option>
          {catalog.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}{item.category ? ` · ${item.category}` : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-4 md:grid-cols-2">
        <LookupSelect label="Team" placeholder="Nessun team" value={teamId} onChange={setTeamId} items={teams} />
        <LookupSelect label="Mezzo" placeholder="Nessun mezzo" value={vehicleId} onChange={setVehicleId} items={vehicles} />
      </div>
      <label className="block">
        <span className="label-caption">Nota iniziale</span>
        <textarea className="form-control mt-2 min-h-28" value={textNote} onChange={(event) => setTextNote(event.target.value)} placeholder="Descrivi il contesto iniziale dell'attività" />
      </label>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {feedback ? <p className="text-sm text-emerald-700">{feedback}</p> : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary" disabled={isSubmitting}>
          {isSubmitting ? "Invio..." : submitLabel}
        </button>
        <Link href="/operazioni/miniapp/bozze" className="btn-secondary">
          Apri bozze locali
        </Link>
      </div>
    </form>
  );
}
