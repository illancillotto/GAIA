import type { ReactNode } from "react";

type ProviderPoolCredential = {
  id: number;
  label: string;
  active: boolean;
  last_used_at: string | null;
  last_authenticated_url?: string | null;
  last_error: string | null;
  consecutive_failures: number;
};

function summarizeProviderCredentialStatus(credential: ProviderPoolCredential): string {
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

export type ProviderPoolLayout<T extends ProviderPoolCredential> = {
  title: string;
  providerName: string;
  identifierHeader: string;
  detailHeaders: readonly string[];
  identifier: (credential: T) => string;
  details: (credential: T) => ReactNode;
};

type ProviderPoolHandlers<T extends ProviderPoolCredential> = {
  onEdit: (credential: T) => void;
  onTest: (credentialId: number) => void;
  onDelete: (credential: T) => void;
};

function SettingsProviderPoolRow<T extends ProviderPoolCredential>({
  credential,
  layout,
  busy,
  testing,
  onEdit,
  onTest,
  onDelete,
}: { credential: T; layout: ProviderPoolLayout<T>; busy: boolean; testing: boolean } & ProviderPoolHandlers<T>) {
  return (
    <tr>
      <td className="font-medium text-gray-900">{credential.label}</td>
      <td>{layout.identifier(credential)}</td>
      <td>
        <div className="space-y-1">
          <p>{summarizeProviderCredentialStatus(credential)}</p>
          {credential.last_error ? (
            <p className="max-w-[34ch] truncate text-xs text-red-600" title={credential.last_error}>
              {credential.last_error}
            </p>
          ) : null}
        </div>
      </td>
      {layout.details(credential)}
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

export function SettingsProviderPoolTable<T extends ProviderPoolCredential>({
  layout,
  description,
  credentials,
  loading,
  busy,
  testingId,
  embedded,
  onEdit,
  onTest,
  onDelete,
}: {
  layout: ProviderPoolLayout<T>;
  description: string;
  credentials: T[];
  loading: boolean;
  busy: boolean;
  testingId: number | null;
  embedded: boolean;
} & ProviderPoolHandlers<T>) {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <div className={`border-b border-[#edf1eb] ${embedded ? "px-5 py-4" : "px-6 py-5"}`}>
        <p className="text-lg font-semibold text-gray-900">{layout.title}</p>
        <p className={`text-sm text-gray-500 ${embedded ? "mt-1.5 leading-5" : "mt-2 leading-6"}`}>{description}</p>
      </div>
      {loading ? (
        <div className={`${embedded ? "p-5" : "p-6"} text-sm text-gray-500`}>{`Caricamento credenziali ${layout.providerName}.`}</div>
      ) : credentials.length === 0 ? (
        <div className={`${embedded ? "p-5" : "p-6"} text-sm text-gray-500`}>{`Nessuna credenziale ${layout.providerName} configurata.`}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Label</th>
                <th>{layout.identifierHeader}</th>
                <th>Stato</th>
                {layout.detailHeaders.map((header) => (
                  <th key={header}>{header}</th>
                ))}
                <th>Fallimenti</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {credentials.map((credential) => (
                <SettingsProviderPoolRow
                  key={credential.id}
                  busy={busy}
                  credential={credential}
                  layout={layout}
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
