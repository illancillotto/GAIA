import { describe, expect, test } from "vitest";

import { pollInazRefreshJob, TERMINAL_SYNC_JOB_STATUSES } from "@/app/presenze/giornaliere/inaz-refresh-polling";
import type { InazRefreshPollDeps } from "@/app/presenze/giornaliere/inaz-refresh-polling";
import type { PresenzeDailyRecord, PresenzeSyncJob } from "@/types/api";

type Overrides = Partial<Pick<InazRefreshPollDeps, "fetchJob" | "fetchRecord">> & { cancelAfter?: "job" | "record" };

function job(status: string): PresenzeSyncJob {
  return { id: "sync-job-1", status, error_detail: "dettaglio" } as PresenzeSyncJob;
}

const record = { id: "record-1", work_date: "2026-05-18" } as PresenzeDailyRecord;

function harness(jobResult: PresenzeSyncJob | null, overrides: Overrides = {}) {
  const calls: unknown[][] = [];
  let cancelled = false;
  const deps: InazRefreshPollDeps = {
    fetchJob: overrides.fetchJob ?? (async () => {
      calls.push(["fetchJob"]);
      if (overrides.cancelAfter === "job") cancelled = true;
      return jobResult as PresenzeSyncJob;
    }),
    fetchRecord: overrides.fetchRecord ?? (async () => {
      calls.push(["fetchRecord"]);
      if (overrides.cancelAfter === "record") cancelled = true;
      return record;
    }),
    isCancelled: () => cancelled,
    describeFailure: (failed) => `fallito:${failed.error_detail}`,
    onJob: (polled) => calls.push(["onJob", polled.status]),
    onSettled: () => calls.push(["onSettled"]),
    onRecordRefreshed: (updated, text) => calls.push(["onRecordRefreshed", updated.id, text]),
    onMessage: (message) => calls.push(["onMessage", message.tone, message.text]),
  };
  return { calls, deps, cancel: () => { cancelled = true; } };
}

describe("pollInazRefreshJob (R183 characterization of the HEAD polling tick)", () => {
  test("exposes the terminal job statuses", () => {
    expect([...TERMINAL_SYNC_JOB_STATUSES]).toEqual(["completed", "failed", "cancelled"]);
  });

  test.each(["pending", "running"])("publishes a non-terminal %s job and waits for the next tick", async (status) => {
    const { calls, deps } = harness(job(status));
    await pollInazRefreshJob(deps);
    expect(calls).toEqual([["fetchJob"], ["onJob", status]]);
  });

  test("ignores a job that arrives after cancellation", async () => {
    const { calls, deps } = harness(job("completed"), { cancelAfter: "job" });
    await pollInazRefreshJob(deps);
    expect(calls).toEqual([["fetchJob"]]);
  });

  test.each(["failed", "cancelled"])("settles a %s job with the described failure", async (status) => {
    const { calls, deps } = harness(job(status));
    await pollInazRefreshJob(deps);
    expect(calls).toEqual([["fetchJob"], ["onJob", status], ["onSettled"], ["onMessage", "error", "fallito:dettaglio"]]);
  });

  test("publishes the completed job before reloading and then applies the refreshed record", async () => {
    const { calls, deps } = harness(job("completed"));
    await pollInazRefreshJob(deps);
    expect(calls).toEqual([
      ["fetchJob"],
      ["onJob", "completed"],
      ["onSettled"],
      ["fetchRecord"],
      ["onRecordRefreshed", "record-1", "Dati INAZ recuperati per 2026-05-18."],
      ["onMessage", "success", "Dati INAZ recuperati per 2026-05-18."],
    ]);
  });

  test("drops the refreshed record when cancelled during the reload", async () => {
    const { calls, deps } = harness(job("completed"), { cancelAfter: "record" });
    await pollInazRefreshJob(deps);
    expect(calls).toEqual([["fetchJob"], ["onJob", "completed"], ["onSettled"], ["fetchRecord"]]);
  });

  test.each([
    [new Error("Polling fallito"), "Polling fallito"],
    ["non-error", "Errore monitoraggio recupero dati da INAZ"],
  ])("settles a polling failure (%s)", async (failure, text) => {
    const { calls, deps } = harness(null, { fetchJob: () => Promise.reject(failure) });
    await pollInazRefreshJob(deps);
    expect(calls).toEqual([["onSettled"], ["onMessage", "error", text]]);
  });

  test("ignores a polling failure after cancellation", async () => {
    const { calls, deps, cancel } = harness(null, { fetchJob: () => { cancel(); return Promise.reject(new Error("tardi")); } });
    await pollInazRefreshJob(deps);
    expect(calls).toEqual([]);
  });

  test("reports a failed reload of the completed record", async () => {
    const { calls, deps } = harness(job("completed"), { fetchRecord: () => Promise.reject(new Error("Ricarica fallita")) });
    await pollInazRefreshJob(deps);
    expect(calls).toEqual([["fetchJob"], ["onJob", "completed"], ["onSettled"], ["onSettled"], ["onMessage", "error", "Ricarica fallita"]]);
  });
});
