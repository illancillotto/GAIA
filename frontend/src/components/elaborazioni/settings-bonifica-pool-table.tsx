import { formatDateTime } from "@/lib/presentation";
import type { BonificaOristaneseCredential } from "@/types/api";

function summarizeBonificaStatus(credential: BonificaOristaneseCredential): string {
  if (!credential.active) {
    return "Disattiva";
  }
  if (credential.last_error) {
    return "Attiva con warning";
  }
  if (credential.last_authenticated_url) {
    return "Autenticata";
  }
  if (credential.last_used_at) {
    return "Operativa";
  }
  return "Pronta";
}

type BonificaPoolHandlers = {
  onEdit: (credential: BonificaOristaneseCredential) => void;
  onTest: (credentialId: number) => void;
  onDelete: (credential: BonificaOristaneseCredential) => void;
};

function SettingsBonificaPoolRow({
  credential,
  busy,
  testing,
  onEdit,
  onTest,
  onDelete,
}: { credential: BonificaOristaneseCredential; busy: boolean; testing: boolean } & BonificaPoolHandlers) {
  return (
    <tr>
      <td className="font-medium text-gray-900">{credential.label}</td>
      <td>{credential.login_identifier}</td>
      <td>
        <div className="space-y-1">
          <p>{summarizeBonificaStatus(credential)}</p>
          {credential.last_error ? (
            <p className="max-w-[34ch] truncate text-xs text-red-600" title={credential.last_error}>
              {credential.last_error}
            </p>
          ) : null}
        </div>
      </td>
      <td>{formatDateTime(credential.last_used_at)}</td>
      <td className="max-w-[28ch] truncate" title={credential.last_authenticated_url ?? undefined}>
        {credential.last_authenticated_url ?? "—"}
      </td>
      <td>{credential.consecutive_failures}</td>
      <td>
        <div className="flex flex-wrap gap-3 text-sm">
          <button
            className="text-[#1D4E35] transition hover:text-[#143726] disabled:cursor-not-allowed disabled:text-gray-300"
            disabled={busy}
            onClick={() => onEdit(credential)}
            type="button"
          >
            Modifica
          </button>
          <button
            className="text-[#1D4E35] transition hover:text-[#143726] disabled:cursor-not-allowed disabled:text-gray-300"
            disabled={testing}
            onClick={() => onTest(credential.id)}
            type="button"
          >
            {testing ? "Test..." : "Test"}
          </button>
          <button
            className="text-red-600 transition hover:text-red-700 disabled:cursor-not-allowed disabled:text-red-200"
            disabled={busy}
            onClick={() => onDelete(credential)}
            type="button"
          >
            Elimina
          </button>
        </div>
      </td>
    </tr>
  );
}

export function SettingsBonificaPoolTable({
  credentials,
  loading,
  busy,
  testingId,
  embedded,
  onEdit,
  onTest,
  onDelete,
}: {
  credentials: BonificaOristaneseCredential[];
  loading: boolean;
  busy: boolean;
  testingId: number | null;
  embedded: boolean;
} & BonificaPoolHandlers) {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <div className={`border-b border-[#edf1eb] ${embedded ? "px-5 py-4" : "px-6 py-5"}`}>
        <p className="text-lg font-semibold text-gray-900">Pool Bonifica Oristanese</p>
        <p className={`text-sm text-gray-500 ${embedded ? "mt-1.5 leading-5" : "mt-2 leading-6"}`}>
          Gestione credenziali del provider Bonifica, con esito ultimo login, URL autenticata e fallimenti consecutivi.
        </p>
      </div>
      {loading ? (
        <div className={`${embedded ? "p-5" : "p-6"} text-sm text-gray-500`}>Caricamento credenziali Bonifica.</div>
      ) : credentials.length === 0 ? (
        <div className={`${embedded ? "p-5" : "p-6"} text-sm text-gray-500`}>Nessuna credenziale Bonifica configurata.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Login</th>
                <th>Stato</th>
                <th>Ultimo uso</th>
                <th>Ultima URL</th>
                <th>Fallimenti</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {credentials.map((credential) => (
                <SettingsBonificaPoolRow
                  key={credential.id}
                  busy={busy}
                  credential={credential}
                  onDelete={onDelete}
                  onEdit={onEdit}
                  onTest={onTest}
                  testing={testingId === credential.id}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
