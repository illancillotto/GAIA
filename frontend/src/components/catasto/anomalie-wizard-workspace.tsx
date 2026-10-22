"use client";

import type { Dispatch, ReactNode, SetStateAction } from "react";

import { Pagination } from "@/components/table/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";

type WizardWorkspacePanelProps = {
  title: string;
  description: string;
  howTo: string;
  busy: boolean;
  itemCount: number;
  total: number;
  toolbar?: ReactNode;
  feedback: ReactNode;
  loadingText: string;
  visibleCount: number;
  emptyTitle: string;
  emptyDescription: string;
  page: number;
  pageCount: number;
  setPage: Dispatch<SetStateAction<number>>;
  children: ReactNode;
};

export function WizardWorkspacePanel(props: WizardWorkspacePanelProps) {
  const { page, pageCount, setPage } = props;
  return (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="section-title">{props.title}</p>
          <p className="section-copy mt-1">{props.description}</p>
        </div>
        <div className="rounded-full bg-[#eef5ef] px-3 py-1 text-sm font-medium text-[#1D4E35]">
          {props.busy ? "Sincronizzazione..." : `${props.itemCount} righe su ${props.total}`}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-[#d9dfd6] bg-[#f6faf6] px-4 py-3 text-sm text-gray-700">
        <span className="font-medium text-gray-900">Come usarlo:</span> {props.howTo}
      </div>

      {props.toolbar}

      {props.feedback}

      {props.busy && props.itemCount === 0 ? (
        <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 px-4 py-5 text-sm text-gray-500">{props.loadingText}</div>
      ) : props.visibleCount === 0 ? (
        <div className="mt-4">
          <EmptyState icon={SearchIcon} title={props.emptyTitle} description={props.emptyDescription} />
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {props.children}
          <Pagination
            pageIndex={page - 1}
            pageCount={pageCount}
            canPreviousPage={page > 1}
            canNextPage={page < pageCount}
            onPreviousPage={() => setPage((current) => Math.max(1, current - 1))}
            onNextPage={() => setPage((current) => (current < pageCount ? current + 1 : current))}
          />
        </div>
      )}
    </article>
  );
}

type WizardBatchControlsProps = {
  busy: boolean;
  applyingId: string | null;
  selectedCount: number;
  onApplyBatch: () => Promise<void>;
  onSelectTop: () => void;
  onClear: () => void;
  note: string;
  setNote: (note: string) => void;
  notePlaceholder: string;
  children: ReactNode;
};

export function WizardBatchControls(props: WizardBatchControlsProps) {
  const { busy, applyingId, selectedCount } = props;
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          disabled={busy || applyingId === "__batch__" || selectedCount === 0}
          onClick={() => void props.onApplyBatch()}
        >
          {applyingId === "__batch__" ? "Applicazione batch..." : `Applica batch (${selectedCount})`}
        </button>
        <button className="btn-secondary" type="button" disabled={busy} onClick={props.onSelectTop}>
          Seleziona top candidate
        </button>
        <button className="btn-secondary" type="button" disabled={busy} onClick={props.onClear}>
          Pulisci selezioni
        </button>
        {props.children}
      </div>

      <div className="mt-4">
        <label className="block text-sm font-medium text-gray-700">
          Nota batch applicata alle correzioni
          <input
            className="form-control mt-1"
            value={props.note}
            onChange={(event) => props.setNote(event.target.value)}
            placeholder={props.notePlaceholder}
          />
        </label>
      </div>
    </>
  );
}
