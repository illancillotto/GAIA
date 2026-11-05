import { type LookupItem, LookupSelect } from "./lookup-select";
import { ReportFormFooter } from "./report-form-footer";

type NuovaSegnalazioneFormProps = {
  categories: LookupItem[];
  severities: LookupItem[];
  teams: LookupItem[];
  vehicles: LookupItem[];
  categoryId: string;
  setCategoryId: (value: string) => void;
  severityId: string;
  setSeverityId: (value: string) => void;
  teamId: string;
  setTeamId: (value: string) => void;
  vehicleId: string;
  setVehicleId: (value: string) => void;
  title: string;
  setTitle: (value: string) => void;
  description: string;
  setDescription: (value: string) => void;
  error: string | null;
  feedback: string | null;
  isSubmitting: boolean;
  submitLabel: string;
  handleSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
};

export function NuovaSegnalazioneForm({
  categories,
  severities,
  teams,
  vehicles,
  categoryId,
  setCategoryId,
  severityId,
  setSeverityId,
  teamId,
  setTeamId,
  vehicleId,
  setVehicleId,
  title,
  setTitle,
  description,
  setDescription,
  error,
  feedback,
  isSubmitting,
  submitLabel,
  handleSubmit,
}: NuovaSegnalazioneFormProps) {
  return (
    <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
      <div className="grid gap-4 md:grid-cols-2">
        <LookupSelect label="Categoria" placeholder="Seleziona categoria" value={categoryId} onChange={setCategoryId} items={categories} />
        <LookupSelect label="Gravità" placeholder="Seleziona gravità" value={severityId} onChange={setSeverityId} items={severities} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <LookupSelect label="Team" placeholder="Nessun team" value={teamId} onChange={setTeamId} items={teams} />
        <LookupSelect label="Mezzo" placeholder="Nessun mezzo" value={vehicleId} onChange={setVehicleId} items={vehicles} />
      </div>
      <label className="block">
        <span className="label-caption">Titolo</span>
        <input className="form-control mt-2" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Titolo segnalazione" />
      </label>
      <label className="block">
        <span className="label-caption">Descrizione</span>
        <textarea className="form-control mt-2 min-h-32" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Descrivi il problema rilevato sul campo" />
      </label>
      <ReportFormFooter error={error} feedback={feedback} isSubmitting={isSubmitting} submitLabel={submitLabel} />
    </form>
  );
}
