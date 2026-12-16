import { SisterSuspendedHint } from "@/components/elaborazioni/sister-suspended";
import { SISTER_REQUESTS_SUSPENDED } from "@/lib/sister-service";
import type { ElaborazioneRichiestaCreateInput } from "@/types/api";

export function SingleRequestSubmit({ busy, searchMode, comuniCount }: { busy: boolean; searchMode: ElaborazioneRichiestaCreateInput["search_mode"]; comuniCount: number }) {
  const idleLabel = searchMode === "soggetto" ? "Avvia ricerca soggetto" : "Avvia visura singola";
  const missingComuni = searchMode === "immobile" && comuniCount === 0;
  return (
    <div className="mt-6 space-y-3">
      <SisterSuspendedHint />
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={SISTER_REQUESTS_SUSPENDED || busy || missingComuni} type="submit">
          {busy ? "Avvio in corso..." : idleLabel}
        </button>
        <p className="text-xs text-gray-400">
          La richiesta crea un batch da una sola riga e parte subito se le credenziali runtime sono presenti.
        </p>
      </div>
    </div>
  );
}

export function BatchUploadActions({ busy, hasFile, onUpload }: { busy: boolean; hasFile: boolean; onUpload: () => void }) {
  return (
    <div className="mt-5 space-y-3">
      <SisterSuspendedHint />
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={SISTER_REQUESTS_SUSPENDED || busy || !hasFile} onClick={onUpload} type="button">
          {busy ? "Validazione..." : "Carica e valida"}
        </button>
        <a className="btn-secondary" download href="/catasto-template.csv">
          Scarica template CSV
        </a>
        <span className="text-xs text-gray-400">Il batch resta `pending` finché non confermi l’avvio.</span>
      </div>
    </div>
  );
}
