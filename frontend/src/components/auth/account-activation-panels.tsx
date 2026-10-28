import type { FormEvent, ReactNode } from "react";

type ActivationOutcomeProps = {
  borderClassName: string;
  title: string;
  message: string;
  children?: ReactNode;
};

function ActivationOutcome({ borderClassName, title, message, children }: ActivationOutcomeProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f5f7f4] p-6">
      <div className={`w-full max-w-sm rounded-[28px] border ${borderClassName} bg-white p-8 text-center shadow-sm`}>
        <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
        <p className="mt-2 text-sm text-gray-600">{message}</p>
        {children}
      </div>
    </div>
  );
}

function GoToLoginButton({ onGoToLogin }: { onGoToLogin: () => void }) {
  return (
    <button
      onClick={onGoToLogin}
      className="mt-6 w-full rounded-full bg-[#1D4E35] py-3 text-sm font-semibold text-white transition hover:bg-[#163d2a]"
    >
      Vai al login
    </button>
  );
}

export function ActivationDone({ onGoToLogin }: { onGoToLogin: () => void }) {
  return (
    <ActivationOutcome
      borderClassName="border-emerald-100"
      title="Account attivato"
      message="Puoi ora accedere a GAIA con password o Google."
    >
      <GoToLoginButton onGoToLogin={onGoToLogin} />
    </ActivationOutcome>
  );
}

export function ActivationInvalidLink({ message }: { message: string }) {
  return <ActivationOutcome borderClassName="border-rose-100" title="Link non valido" message={message} />;
}

export function ActivationAlreadyActivated({ onGoToLogin }: { onGoToLogin: () => void }) {
  return (
    <ActivationOutcome
      borderClassName="border-gray-200"
      title="Account già attivato"
      message="Questo link non è più utilizzabile. Accedi normalmente."
    >
      <GoToLoginButton onGoToLogin={onGoToLogin} />
    </ActivationOutcome>
  );
}

type PasswordFieldProps = {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
};

function PasswordField({ label, value, placeholder, onChange }: PasswordFieldProps) {
  return (
    <div>
      <label className="label-caption mb-1 block">{label}</label>
      <input
        type="password"
        className="form-control w-full"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required
        autoComplete="new-password"
      />
    </div>
  );
}

function ActivationHeader({ username, email }: { username: string; email: string }) {
  return (
    <div className="mb-6 text-center">
      <h1 className="text-xl font-semibold text-gray-900">Attiva il tuo account GAIA</h1>
      <p className="mt-1 text-sm text-gray-500">
        Username <strong>{username}</strong> • {email}
      </p>
    </div>
  );
}

type ActivationFormCardProps = {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  submitError: string | null;
  submitting: boolean;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent) => Promise<void>;
};

export function ActivationFormCard({
  username,
  email,
  password,
  confirmPassword,
  submitError,
  submitting,
  onPasswordChange,
  onConfirmPasswordChange,
  onSubmit,
}: ActivationFormCardProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f5f7f4] p-6">
      <div className="w-full max-w-sm rounded-[28px] border border-[#e6ebe5] bg-white p-8 shadow-sm">
        <ActivationHeader username={username} email={email} />

        <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
          <PasswordField
            label="Nuova password"
            value={password}
            placeholder="Minimo 8 caratteri"
            onChange={onPasswordChange}
          />
          <PasswordField
            label="Conferma password"
            value={confirmPassword}
            placeholder="Ripeti la password"
            onChange={onConfirmPasswordChange}
          />

          {submitError ? (
            <p className="rounded-[14px] border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {submitError}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#1D4E35] py-3 text-sm font-semibold text-white transition hover:bg-[#163d2a] disabled:opacity-50"
          >
            {submitting ? "Attivazione in corso..." : "Attiva account"}
          </button>
        </form>
      </div>
    </div>
  );
}
