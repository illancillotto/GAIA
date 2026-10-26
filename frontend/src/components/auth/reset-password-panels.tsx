import type { FormEvent, ReactNode } from "react";

import { AlertBanner } from "@/components/ui/alert-banner";
import type { PasswordResetInfo } from "@/types/api";

type ResetPasswordOutcomeProps = {
  borderClassName: string;
  title: string;
  message: string;
  children: ReactNode;
};

function ResetPasswordOutcome({ borderClassName, title, message, children }: ResetPasswordOutcomeProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f4] p-6">
      <section className={`w-full max-w-sm rounded-[28px] border ${borderClassName} bg-white p-8 text-center shadow-sm`}>
        <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
        <p className="mt-2 text-sm text-gray-600">{message}</p>
        {children}
      </section>
    </main>
  );
}

export function ResetPasswordDone({ onGoToLogin }: { onGoToLogin: () => void }) {
  return (
    <ResetPasswordOutcome
      borderClassName="border-emerald-100"
      title="Password aggiornata"
      message="Puoi ora accedere a GAIA con la nuova password."
    >
      <button
        className="mt-6 w-full rounded-full bg-[#1D4E35] py-3 text-sm font-semibold text-white transition hover:bg-[#163d2a]"
        onClick={onGoToLogin}
        type="button"
      >
        Vai al login
      </button>
    </ResetPasswordOutcome>
  );
}

export function ResetPasswordInvalidLink({ message }: { message: string }) {
  return (
    <ResetPasswordOutcome borderClassName="border-rose-100" title="Link non valido" message={message}>
      <a className="mt-6 block rounded-full bg-[#1D4E35] py-3 text-sm font-semibold text-white" href="/auth/password-dimenticata">
        Richiedi un nuovo link
      </a>
    </ResetPasswordOutcome>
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
    <label className="block text-sm font-medium text-gray-700">
      {label}
      <input
        className="form-control mt-2 w-full"
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="new-password"
      />
    </label>
  );
}

function ResetPasswordHeader({ info }: { info: PasswordResetInfo }) {
  return (
    <div className="mb-6 text-center">
      <span className="font-label mb-2 block text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-400">
        Ripristino accesso
      </span>
      <h1 className="text-2xl font-semibold text-[#1D4E35]">Imposta nuova password</h1>
      <p className="mt-2 text-sm text-gray-500">
        Account <strong>{info.username}</strong> - {info.email}
      </p>
    </div>
  );
}

type ResetPasswordFormCardProps = {
  info: PasswordResetInfo;
  password: string;
  confirmPassword: string;
  submitError: string | null;
  submitting: boolean;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
};

export function ResetPasswordFormCard({
  info,
  password,
  confirmPassword,
  submitError,
  submitting,
  onPasswordChange,
  onConfirmPasswordChange,
  onSubmit,
}: ResetPasswordFormCardProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f4] px-6 py-12">
      <section className="w-full max-w-md rounded-[28px] border border-[#e6ebe5] bg-white p-8 shadow-sm">
        <ResetPasswordHeader info={info} />

        <form className="space-y-4" onSubmit={(event) => void onSubmit(event)} noValidate>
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
            <AlertBanner variant="danger" title="Ripristino non riuscito">
              {submitError}
            </AlertBanner>
          ) : null}

          <button
            className="w-full rounded-full bg-[#1D4E35] py-3 text-sm font-semibold text-white transition hover:bg-[#163d2a] disabled:opacity-50"
            disabled={submitting}
            type="submit"
          >
            {submitting ? "Aggiornamento in corso..." : "Aggiorna password"}
          </button>
        </form>
      </section>
    </main>
  );
}
