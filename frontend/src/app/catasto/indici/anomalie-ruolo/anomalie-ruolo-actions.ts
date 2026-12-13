import type { AnomalieRuoloData } from "@/app/catasto/indici/anomalie-ruolo/use-anomalie-ruolo-data";
import { catastoAssignIndiciRuoloEsclusoDistretto } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatIndiceRuoloExcludedParticella } from "@/types/catasto";

export function createAnomalieRuoloActions(data: AnomalieRuoloData, selected: CatIndiceRuoloExcludedParticella | null) {
  async function assignDistretto(): Promise<void> {
    if (!selected?.cat_particella_id || !data.distrettoId) {
      data.setError("Seleziona una particella correggibile e un distretto.");
      return;
    }
    const token = getStoredAccessToken();
    if (!token) {
      data.setError("Sessione non disponibile: effettua nuovamente l'accesso.");
      return;
    }
    data.setIsSaving(true);
    data.setError(null);
    data.setMessage(null);
    try {
      const response = await catastoAssignIndiciRuoloEsclusoDistretto(token, {
        cat_particella_id: selected.cat_particella_id,
        distretto_id: data.distrettoId,
        note: data.note,
      });
      data.setMessage(
        response.updated
          ? `Distretto assegnato: ${response.num_distretto} · ${response.nome_distretto ?? "Distretto"}`
          : "La particella era già allineata al distretto selezionato.",
      );
      data.setDistrettoId("");
      await data.loadData();
    } catch (saveError) {
      data.setError(saveError instanceof Error ? saveError.message : "Errore salvataggio distretto.");
    } finally {
      data.setIsSaving(false);
    }
  }

  return { assignDistretto };
}
