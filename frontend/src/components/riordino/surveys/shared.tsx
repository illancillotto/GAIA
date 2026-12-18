"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

import { errorMessage, ErrorNote } from "@/components/ruolo/crea-avviso/shared";
import { readSurvey } from "@/lib/riordino-survey-api";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

export type Access = { token: string; canManage: boolean };

/** Opens the content once the session is known: who cannot write never sees the write buttons. */
export function SurveyAccess({ children }: { children: (access: Access) => ReactNode }) {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) return <p role="status">Verifica accesso alle indagini...</p>;
  return <>{children({ token: session.token, canManage: session.grantedSectionKeys.includes("riordino.indagini.manage") })}</>;
}

type Resource<T> = { path: string; data: T | null; error: string | null };

/**
 * Loads `path` again whenever it or the revision changes. When a reload fails the data already
 * shown stay on the page, next to the error: what the operator was writing is not lost.
 */
export function useSurveyResource<T>(token: string, path: string, revision = 0): Resource<T> {
  const [state, setState] = useState<Resource<T>>({ path, data: null, error: null });
  useEffect(() => {
    let active = true;
    const update = (change: (data: T | null) => Resource<T>) => {
      if (active) setState((current) => change(current.path === path ? current.data : null));
    };
    readSurvey<T>(token, path).then(
      (data) => update(() => ({ path, data, error: null })),
      (failure: unknown) => update((data) => ({ path, data, error: errorMessage(failure) })),
    );
    return () => { active = false; };
  }, [token, path, revision]);
  return state.path === path ? state : { path, data: null, error: null };
}

type CommandState = { busy: boolean; error: string | null; done: string | null };

/** Runs one action at a time; the text it returns tells the operator what was done. */
export function useCommand() {
  const [state, setState] = useState<CommandState>({ busy: false, error: null, done: null });
  const run = useCallback(async (action: () => Promise<string | void>) => {
    setState({ busy: true, error: null, done: null });
    try {
      const done = await action();
      setState({ busy: false, error: null, done: done ?? null });
    } catch (failure) {
      setState({ busy: false, error: errorMessage(failure), done: null });
    }
  }, []);
  return { ...state, run };
}

export type Command = ReturnType<typeof useCommand>;

export function CommandNote({ command }: { command: Command }) {
  return (
    <>
      <ErrorNote error={command.error} />
      {command.done ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{command.done}</p> : null}
    </>
  );
}

export function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-4 rounded-[28px] border border-[#d8dfd3] bg-white p-5 shadow-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return <label className={`block space-y-1 text-sm text-gray-700 ${wide ? "md:col-span-2" : ""}`}><span>{label}</span>{children}</label>;
}

type DialogProps = { title: string; subtitle?: string; actions?: ReactNode; warning?: string | null; onClose: () => void; children: ReactNode };

export function Dialog({ title, subtitle, actions, warning, onClose, children }: DialogProps) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-gray-950/35 p-2 sm:p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
            {subtitle ? <p className="text-sm text-gray-500">{subtitle}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {warning ? <span role="alert" className="text-sm text-amber-800">{warning}</span> : null}
            {actions}
            <button type="button" className="btn-secondary" onClick={onClose}>Chiudi</button>
          </div>
        </header>
        <div className="space-y-5 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ label, tabs, current, onChange }: { label: string; tabs: readonly (readonly [T, string])[]; current: T; onChange: (tab: T) => void }) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-gray-200">
      {tabs.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={key === current}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${key === current ? "border-[#1D4E35] text-[#1D4E35]" : "border-transparent text-gray-500 hover:text-gray-800"}`}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export { errorMessage, ErrorNote };
