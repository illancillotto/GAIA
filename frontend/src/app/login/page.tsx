"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { type ReadonlyURLSearchParams, useRouter, useSearchParams } from "next/navigation";

import { AlertBanner } from "@/components/ui/alert-banner";
import { LoginHelpLinks } from "@/components/auth/login-help-links";
import { getApiBaseUrl, getAuthProviders, login, SESSION_EXPIRED_MESSAGE } from "@/lib/api";
import {
  getClientDeviceLabel,
  getStoredAccessToken,
  getStoredClientDeviceId,
  resolvePostLoginPath,
  setStoredAccessToken,
} from "@/lib/auth";
import { cn } from "@/lib/cn";

const modules = [
  { name: "GAIA NAS Control", icon: "storage", status: "Operativo", active: true },
  { name: "GAIA Rete", icon: "hub", status: "Operativo", active: true },
  { name: "GAIA Utenze", icon: "badge", status: "In sviluppo", active: false },
  { name: "GAIA Operazioni", icon: "local_shipping", status: "In sviluppo", active: false },
  { name: "GAIA Riordino", icon: "description", status: "In sviluppo", active: false },
  { name: "GAIA Ruolo", icon: "receipt_long", status: "In sviluppo", active: false },
  { name: "GAIA Elaborazioni", icon: "sync_alt", status: "In sviluppo", active: false },
  { name: "GAIA Wiki", icon: "menu_book", status: "Operativo", active: true },
  { name: "GAIA Presenze", icon: "calendar_month", status: "Operativo", active: true },
  { name: "GAIA Catasto", icon: "account_balance", status: "Non avviato", active: false },
  { name: "GAIA Inventario", icon: "inventory_2", status: "Non avviato", active: false },
];

type LoginRouter = ReturnType<typeof useRouter>;

/** Internal page to open after login (`?next=`); users already logged in go there directly. */
function usePostLoginPath(router: LoginRouter, searchParams: ReadonlyURLSearchParams): string {
  const postLoginPath = resolvePostLoginPath(searchParams.get("next"));
  useEffect(() => {
    if (getStoredAccessToken()) {
      router.replace(postLoginPath);
    }
  }, [router, postLoginPath]);
  return postLoginPath;
}

function SessionExpiredNotice({ searchParams, hidden }: { searchParams: ReadonlyURLSearchParams; hidden: boolean }) {
  if (hidden || searchParams.get("reason") !== "session_expired") {
    return null;
  }
  return (
    <div className="mb-6">
      <AlertBanner variant="warning" title="Sessione scaduta">
        {SESSION_EXPIRED_MESSAGE}
      </AlertBanner>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageContent />
    </Suspense>
  );
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [didAttemptSubmit, setDidAttemptSubmit] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleStartUrl, setGoogleStartUrl] = useState(`${getApiBaseUrl()}/auth/google/start`);

  const postLoginPath = usePostLoginPath(router, searchParams);

  useEffect(() => {
    const accessToken = searchParams.get("access_token");
    const authError = searchParams.get("auth_error");

    if (accessToken) {
      setStoredAccessToken(accessToken);
      router.replace("/");
      router.refresh();
      return;
    }

    if (authError) {
      setError(authError);
    }
  }, [router, searchParams]);

  useEffect(() => {
    getAuthProviders()
      .then((providers) => setGoogleEnabled(providers.google))
      .catch(() => setGoogleEnabled(false));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    const deviceId = getStoredClientDeviceId();
    const deviceLabel = getClientDeviceLabel();
    if (deviceId) {
      params.set("device_id", deviceId);
    }
    if (deviceLabel) {
      params.set("device_label", deviceLabel);
    }
    const suffix = params.toString();
    setGoogleStartUrl(`${getApiBaseUrl()}/auth/google/start${suffix ? `?${suffix}` : ""}`);
  }, []);

  const usernameHasError = didAttemptSubmit && username.trim().length === 0;
  const passwordHasError = didAttemptSubmit && password.trim().length === 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setDidAttemptSubmit(true);
    setError(null);

    if (!username.trim() || !password.trim()) {
      setError("Compila username o email e password per continuare.");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await login(username.trim(), password, {
        deviceId: getStoredClientDeviceId(),
        deviceLabel: getClientDeviceLabel(),
      });
      setStoredAccessToken(response.access_token);
      router.push(postLoginPath);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Accesso non riuscito");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface font-body">
      {/* TopAppBar */}
      <header className="bg-surface fixed top-0 w-full z-50">
        <div className="flex justify-between items-center w-full px-5 py-4 max-w-screen-2xl mx-auto sm:px-8">
          <span className="font-headline text-3xl font-bold tracking-tight text-primary sm:text-2xl">GAIA</span>
          <nav className="hidden md:flex gap-8 items-center">
            <span className="font-body font-medium text-outline">home GAIA</span>
            <span className="font-body font-medium text-outline">Moduli</span>
            <a className="font-body font-medium text-outline transition-colors hover:text-primary" href="/wiki">
              Wiki
            </a>
            <span className="font-body font-medium text-outline">Supporto</span>
            <span className="font-body font-medium text-outline">Documentazione</span>
            <span className="bg-primary text-on-primary px-6 py-2 rounded-lg font-medium text-sm">
              Accesso
            </span>
          </nav>
        </div>
        <div className="bg-surface-container h-[1px] w-full" />
      </header>

      {/* Main */}
      <main className="flex-grow flex items-stretch pt-[73px]">
        {/* Left panel: modules showcase */}
        <section className="hidden lg:flex w-5/12 bg-surface-container-low flex-col justify-center px-16 relative overflow-hidden">
          {/* Decorative texture */}
          <div className="absolute inset-0 opacity-10 pointer-events-none" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="w-full h-full object-cover"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuA6M5oi-qG40LeL5NWjBJwibCrQ8BXn8LGKkMwotR_pdSguPPpMSgoKdzBleRVbhSRxzxadlrtTPFCJAznIqeZAg1NVhaMd2-NcTe12Cdg-ZkOamN_HIMAPq5D_4-ko3BgsCLGoCZpg3ouo4BmuTbegh4egXQp8JERy-CZiBr5BWxhdZGDTr6fqBaxVcOHb-pk6nDgdfUHJKnGEQ2nwZWmt7Jnft00SN3AUvZNM4hnDb7vHsiSVVGFO1fZSfqqePPMHyR1GdeOguEJs"
              alt=""
            />
          </div>

          <div className="relative z-10">
            <h2 className="font-headline text-5xl font-bold text-primary mb-6 leading-tight">
              Piattaforma modulare unificata
            </h2>
            <p className="text-on-surface-variant text-lg mb-12 max-w-md font-light leading-relaxed">
              GAIA centralizza i moduli del Consorzio in un unico accesso: oggi NAS Control e Rete sono
              operativi, la Wiki e disponibile con assistente contestuale, mentre gli altri domini restano
              in sviluppo o non ancora avviati.
            </p>

            <div className="space-y-6">
              {modules.map((mod) => (
                <div key={mod.name} className="flex items-center justify-between group">
                  <div className="flex items-center gap-4">
                    <span className="material-symbols-outlined text-outline text-3xl group-hover:text-primary transition-colors">
                      {mod.icon}
                    </span>
                    <span className="font-headline text-xl text-primary font-medium">{mod.name}</span>
                  </div>
                  <span
                    className={cn(
                      "px-3 py-1 rounded-full text-[10px] tracking-widest uppercase font-bold",
                      mod.active
                        ? "bg-primary-fixed text-on-primary-fixed"
                        : "bg-tertiary-fixed-dim text-on-tertiary-fixed-variant",
                    )}
                  >
                    {mod.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right panel: login form */}
        <section className="flex-grow flex flex-col justify-center items-center px-2 bg-surface sm:px-6">
          <div className="w-full max-w-[25.5rem] sm:max-w-md">
            <div className="mb-8 text-center sm:mb-12 lg:text-left">
              <span className="font-label text-[13px] tracking-[0.15em] uppercase text-outline font-semibold mb-2 block sm:text-[10px] sm:tracking-[0.2em]">
                Identità e Accesso
              </span>
              <h1 className="font-headline text-5xl font-bold text-primary mb-4 tracking-tight sm:text-4xl">
                Accesso
              </h1>
              <p className="text-[18px] leading-8 text-on-surface-variant font-light sm:text-base sm:leading-relaxed">
                Inserisci le tue credenziali autorizzate per accedere ai moduli GAIA abilitati sul tuo profilo.
              </p>
            </div>

            <SessionExpiredNotice searchParams={searchParams} hidden={Boolean(error)} />
            {error ? (
              <div className="mb-6">
                <AlertBanner variant="danger" title="Accesso non riuscito">
                  {error}
                </AlertBanner>
              </div>
            ) : null}

            <form
              className={cn("space-y-8", error ? "animate-login-shake" : "")}
              onSubmit={(event) => void handleSubmit(event)}
              noValidate
            >
              {/* Username */}
              <div className="space-y-2">
                <label
                  className="font-label text-[13px] tracking-[0.13em] uppercase text-outline font-bold sm:text-[10px] sm:tracking-widest"
                  htmlFor="username"
                >
                  Username o email
                </label>
                <div className="relative group">
                  <input
                    id="username"
                    name="username"
                    type="text"
                    placeholder="m.rossi@consorzio.it"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    aria-invalid={usernameHasError}
                    className={cn(
                      "w-full min-h-[4.5rem] rounded-2xl bg-surface-container-lowest border-0 ring-1 px-5 py-5 pr-16 text-[20px] leading-7 text-on-surface outline-none transition-all sm:min-h-0 sm:rounded sm:px-4 sm:py-4 sm:pr-12 sm:text-base sm:leading-6",
                      usernameHasError
                        ? "ring-error focus:ring-2 focus:ring-error"
                        : "ring-outline-variant/30 focus:ring-2 focus:ring-primary",
                    )}
                  />
                  <span
                    className="material-symbols-outlined absolute right-5 top-1/2 -translate-y-1/2 text-[28px] text-outline group-focus-within:text-primary transition-colors select-none pointer-events-none sm:right-4 sm:text-2xl"
                    aria-hidden
                  >
                    alternate_email
                  </span>
                </div>
                {usernameHasError ? (
                  <p className="text-sm text-error">Inserisci username o email.</p>
                ) : null}
              </div>

              {/* Password */}
              <div className="space-y-2">
                <label
                  className="font-label text-[13px] tracking-[0.13em] uppercase text-outline font-bold sm:text-[10px] sm:tracking-widest"
                  htmlFor="password"
                >
                  Password
                </label>
                <div className="relative group">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={passwordHasError}
                    className={cn(
                      "w-full min-h-[4.5rem] rounded-2xl bg-surface-container-lowest border-0 ring-1 px-5 py-5 pr-16 text-[20px] leading-7 text-on-surface outline-none transition-all sm:min-h-0 sm:rounded sm:px-4 sm:py-4 sm:pr-12 sm:text-base sm:leading-6",
                      passwordHasError
                        ? "ring-error focus:ring-2 focus:ring-error"
                        : "ring-outline-variant/30 focus:ring-2 focus:ring-primary",
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Nascondi password" : "Mostra password"}
                    className="material-symbols-outlined absolute right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full text-[28px] text-outline transition-colors hover:text-primary sm:right-1 sm:h-11 sm:w-11 sm:text-[24px]"
                  >
                    {showPassword ? "visibility_off" : "visibility"}
                  </button>
                </div>
                {passwordHasError ? (
                  <p className="text-sm text-error">Inserisci la password.</p>
                ) : null}
                <LoginHelpLinks />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[4.25rem] rounded-2xl bg-primary px-5 py-5 text-[19px] font-semibold tracking-wide text-on-primary transition hover:opacity-90 active:opacity-80 disabled:cursor-not-allowed disabled:opacity-60 flex items-center justify-center gap-3 sm:min-h-0 sm:rounded sm:py-4 sm:text-sm sm:font-medium"
              >
                {isSubmitting ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Accesso in corso...
                  </>
                ) : (
                  "Accedi alla piattaforma"
                )}
              </button>

              {googleEnabled ? (
                <>
                  <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-surface-container" />
                    <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-outline">oppure</span>
                    <div className="h-px flex-1 bg-surface-container" />
                  </div>
                  <a
                    href={googleStartUrl}
                    className="flex min-h-[4rem] w-full items-center justify-center gap-3 rounded-2xl border border-outline-variant/30 bg-white px-5 py-5 text-base font-medium tracking-wide text-primary transition hover:border-primary hover:bg-surface-container-low sm:min-h-0 sm:rounded sm:py-4 sm:text-sm"
                  >
                    <span className="text-base font-semibold">G</span>
                    Accedi con Google
                  </a>
                  <p className="text-center text-xs text-outline">
                    Disponibile in modalità test per account Google autorizzati.
                  </p>
                </>
              ) : null}
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
