"use client";

import { useEffect, useState, type ReactNode } from "react";

import { ApiError } from "@/lib/api";
import { readCreaAvviso } from "@/lib/ruolo-crea-avviso-api";
import type { Decimal } from "@/types/ruolo-crea-avviso";

export type Access = { token: string; canManage: boolean; canAdmin: boolean };

export function euro(value: Decimal | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return Number(value).toLocaleString("it-IT", { style: "currency", currency: "EUR", useGrouping: true });
}

export function decimal(value: Decimal | null | undefined, digits = 2): string {
  if (value === null || value === undefined) return "—";
  return Number(value).toLocaleString("it-IT", { maximumFractionDigits: digits, useGrouping: true });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Operazione non riuscita";
}

/** The subject that blocks a duplicate creation: the backend sends it in the 409 detail. */
export function conflictSubjectId(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const data = error.detailData as { subject_id?: unknown; detail?: { subject_id?: unknown } | null } | null | undefined;
  const id = data?.detail?.subject_id ?? data?.subject_id;
  return typeof id === "string" ? id : null;
}

/** Italian decimal input ("0,6") to the string the backend parses; empty means no value. */
export function toDecimalInput(value: string): string | null {
  const clean = value.trim().replace(",", ".");
  return clean === "" ? null : clean;
}

export function useDebounced<T>(value: T, delay: number): T {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setCurrent(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return current;
}

type Reader = <T>(token: string, path: string) => Promise<T>;
type Resource<T> = { path: string | null; data: T | null; error: string | null };

/** Loads `path` again whenever it or the revision changes; a null path loads nothing. `read` must be a stable function. */
export function useResource<T>(token: string, path: string | null, revision = 0, read: Reader = readCreaAvviso): Resource<T> {
  const [state, setState] = useState<Resource<T>>({ path, data: null, error: null });
  useEffect(() => {
    if (path === null) return;
    let active = true;
    read<T>(token, path).then(
      (data) => active && setState({ path, data, error: null }),
      (error: unknown) => active && setState({ path, data: null, error: errorMessage(error) }),
    );
    return () => { active = false; };
  }, [token, path, revision, read]);
  return state.path === path ? state : { path, data: null, error: null };
}

export function ErrorNote({ error }: { error: string | null | undefined }) {
  return error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null;
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="space-y-4 rounded-[28px] border border-[#d8dfd3] bg-white p-5 shadow-panel">
    <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
    {children}
  </section>;
}

export function Table({ label, head, children }: { label: string; head: ReactNode[]; children: ReactNode }) {
  return <div className="max-h-[60vh] overflow-auto"><table aria-label={label} className="data-table table-scroll">
    <thead><tr>{head.map((cell, index) => <th key={index} scope="col">{cell}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}
