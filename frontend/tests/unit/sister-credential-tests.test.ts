import { describe, expect, test, vi } from "vitest";

import {
  classifySisterCredentialTest,
  isSisterCredentialTestRunning,
  shouldRefreshSisterCredentialAfterTest,
  testSisterCredentialPool,
  type SisterCredentialTestProgress,
} from "@/lib/sister-credential-tests";
import type { ElaborazioneCredential, ElaborazioneCredentialTestResult } from "@/types/api";

function credential(id: string): ElaborazioneCredential {
  return {
    id,
    user_id: 1,
    label: `Profilo ${id}`,
    sister_username: `user-${id}`,
    convenzione: null,
    codice_richiesta: null,
    ufficio_provinciale: "ORISTANO Territorio",
    active: true,
    is_default: false,
    verified_at: null,
    created_at: "2026-08-20T08:00:00Z",
    updated_at: "2026-08-20T08:00:00Z",
  };
}

function result(
  id: string,
  overrides: Partial<ElaborazioneCredentialTestResult> = {},
): ElaborazioneCredentialTestResult {
  return {
    id,
    credential_id: "credential-1",
    status: "completed",
    success: true,
    mode: "worker",
    reachable: true,
    authenticated: true,
    message: "ok",
    verified_at: "2026-08-20T08:05:00Z",
    created_at: "2026-08-20T08:00:00Z",
    started_at: "2026-08-20T08:01:00Z",
    completed_at: "2026-08-20T08:05:00Z",
    ...overrides,
  };
}

describe("SISTER credential test orchestration", () => {
  test("classifies running, authenticated, reachable and failed outcomes", () => {
    expect(isSisterCredentialTestRunning("pending")).toBe(true);
    expect(isSisterCredentialTestRunning("processing")).toBe(true);
    expect(isSisterCredentialTestRunning("completed")).toBe(false);
    expect(shouldRefreshSisterCredentialAfterTest(false, "completed")).toBe(true);
    expect(shouldRefreshSisterCredentialAfterTest(true, "completed")).toBe(false);
    expect(shouldRefreshSisterCredentialAfterTest(false, "processing")).toBe(false);

    expect(
      classifySisterCredentialTest("credential-1", result("pending", { status: "pending", message: null })).phase,
    ).toBe("running");
    expect(
      classifySisterCredentialTest("credential-1", result("processing", { status: "processing" })).message,
    ).toBe("ok");
    expect(classifySisterCredentialTest("credential-1", result("success")).phase).toBe("success");
    expect(
      classifySisterCredentialTest("credential-1", result("success-fallback", { message: null })).message,
    ).toBe("Autenticazione SISTER confermata.");
    expect(
      classifySisterCredentialTest(
        "credential-1",
        result("warning-success", { authenticated: false, success: true, reachable: false }),
      ).phase,
    ).toBe("warning");
    expect(
      classifySisterCredentialTest(
        "credential-1",
        result("warning-reachable", { authenticated: false, success: false, reachable: true, message: null }),
      ).message,
    ).toBe("Portale raggiungibile, autenticazione non confermata.");
    expect(
      classifySisterCredentialTest(
        "credential-1",
        result("failed", { status: "failed", authenticated: false, success: false, reachable: false }),
      ).phase,
    ).toBe("error");
    expect(
      classifySisterCredentialTest(
        "credential-1",
        result("failed-fallback", {
          status: "failed",
          authenticated: false,
          success: null,
          reachable: null,
          message: null,
        }),
      ).message,
    ).toBe("Test credenziale SISTER fallito.");
  });

  test("runs every credential sequentially and continues after a failed request", async () => {
    const credentials = [credential("one"), credential("two"), credential("three")];
    const events: string[] = [];
    const progress: SisterCredentialTestProgress[] = [];
    const terminalResults: ElaborazioneCredentialTestResult[] = [];

    const run = await testSisterCredentialPool({
      credentials,
      startTest: async (credentialId) => {
        events.push(`start:${credentialId}`);
        if (credentialId === "two") {
          throw new Error("credenziale rifiutata");
        }
        return result(`test-${credentialId}`, { credential_id: credentialId });
      },
      getTest: vi.fn(),
      onProgress: (item) => progress.push(item),
      onTerminalResult: (item) => {
        terminalResults.push(item);
        events.push(`done:${item.credential_id}`);
      },
    });

    expect(run).toEqual({ cancelled: false, processed: 3 });
    expect(events).toEqual(["start:one", "done:one", "start:two", "start:three", "done:three"]);
    expect(progress.find((item) => item.credentialId === "two" && item.phase === "error")?.message).toBe(
      "credenziale rifiutata",
    );
    expect(terminalResults).toHaveLength(2);
  });

  test("polls a pending test until completion", async () => {
    const getTest = vi
      .fn()
      .mockResolvedValueOnce(result("test-one", { status: "processing", authenticated: null, success: null }))
      .mockResolvedValueOnce(result("test-one"));
    const progress: SisterCredentialTestProgress[] = [];

    const run = await testSisterCredentialPool({
      credentials: [credential("one")],
      startTest: vi.fn().mockResolvedValue(
        result("test-one", { status: "pending", authenticated: null, success: null, reachable: null, message: null }),
      ),
      getTest,
      onProgress: (item) => progress.push(item),
      wait: vi.fn().mockResolvedValue(undefined),
      pollIntervalMs: 5,
      maxPollAttempts: 3,
    });

    expect(run).toEqual({ cancelled: false, processed: 1 });
    expect(getTest).toHaveBeenCalledTimes(2);
    expect(progress.map((item) => item.phase)).toEqual(["running", "running", "running", "success"]);
  });

  test("reports a timeout when the configured polling budget is exhausted", async () => {
    const progress: SisterCredentialTestProgress[] = [];
    const pending = result("test-one", { status: "pending", authenticated: null, success: null });

    await testSisterCredentialPool({
      credentials: [credential("one")],
      startTest: vi.fn().mockResolvedValue(pending),
      getTest: vi.fn(),
      onProgress: (item) => progress.push(item),
      maxPollAttempts: 0,
    });

    expect(progress.at(-1)).toMatchObject({
      phase: "error",
      message: "Timeout: il worker non ha concluso il test entro il tempo previsto.",
      result: pending,
    });
  });

  test("marks all credentials as stopped when already cancelled", async () => {
    const controller = new AbortController();
    const progress: SisterCredentialTestProgress[] = [];
    controller.abort();

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two")],
      startTest: vi.fn(),
      getTest: vi.fn(),
      onProgress: (item) => progress.push(item),
      signal: controller.signal,
    });

    expect(run).toEqual({ cancelled: true, processed: 0 });
    expect(progress.map((item) => [item.credentialId, item.phase])).toEqual([
      ["one", "stopped"],
      ["two", "stopped"],
    ]);
  });

  test("stops the current and following credentials when cancelled while polling", async () => {
    const controller = new AbortController();
    const progress: SisterCredentialTestProgress[] = [];

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two")],
      startTest: vi.fn().mockResolvedValue(
        result("test-one", { status: "pending", authenticated: null, success: null }),
      ),
      getTest: vi.fn(),
      onProgress: (item) => progress.push(item),
      signal: controller.signal,
      wait: async () => controller.abort(),
    });

    expect(run).toEqual({ cancelled: true, processed: 0 });
    expect(progress.slice(-2).map((item) => item.phase)).toEqual(["stopped", "stopped"]);
  });

  test("handles cancellation raised during the start request", async () => {
    const controller = new AbortController();
    const progress: SisterCredentialTestProgress[] = [];

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two")],
      startTest: async () => {
        controller.abort();
        throw new Error("aborted request");
      },
      getTest: vi.fn(),
      onProgress: (item) => progress.push(item),
      signal: controller.signal,
    });

    expect(run.cancelled).toBe(true);
    expect(progress.slice(-2).map((item) => item.phase)).toEqual(["stopped", "stopped"]);
  });

  test("uses the fallback message for non-Error failures", async () => {
    const progress: SisterCredentialTestProgress[] = [];

    await testSisterCredentialPool({
      credentials: [credential("one")],
      startTest: async () => {
        throw "network";
      },
      getTest: vi.fn(),
      onProgress: (item) => progress.push(item),
    });

    expect(progress.at(-1)?.message).toBe("Errore imprevisto durante il test SISTER.");
  });

  test("checks cancellation between two completed credentials", async () => {
    const controller = new AbortController();
    const progress: SisterCredentialTestProgress[] = [];

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two")],
      startTest: async (credentialId) => result(`test-${credentialId}`, { credential_id: credentialId }),
      getTest: vi.fn(),
      onProgress: (item) => progress.push(item),
      onTerminalResult: () => controller.abort(),
      signal: controller.signal,
    });

    expect(run).toEqual({ cancelled: true, processed: 1 });
    expect(progress.at(-1)).toMatchObject({ credentialId: "two", phase: "stopped" });
  });

  test("supports an empty pool", async () => {
    await expect(
      testSisterCredentialPool({
        credentials: [],
        startTest: vi.fn(),
        getTest: vi.fn(),
        onProgress: vi.fn(),
      }),
    ).resolves.toEqual({ cancelled: false, processed: 0 });
  });

  test("uses the browser timer and default polling limits", async () => {
    vi.useFakeTimers();
    try {
      const promise = testSisterCredentialPool({
        credentials: [credential("one")],
        startTest: vi.fn().mockResolvedValue(
          result("test-one", { status: "pending", authenticated: null, success: null }),
        ),
        getTest: vi.fn().mockResolvedValue(result("test-one")),
        onProgress: vi.fn(),
      });
      await vi.advanceTimersByTimeAsync(1500);
      await expect(promise).resolves.toEqual({ cancelled: false, processed: 1 });
    } finally {
      vi.useRealTimers();
    }
  });
  test("characterizes the exact call order, polling arguments and progress messages", async () => {
    const calls: string[] = [];
    const progress: SisterCredentialTestProgress[] = [];
    const pending = result("test-one", { status: "pending", authenticated: null, success: null, message: null });
    const processing = result("test-one-b", { status: "processing", authenticated: null, success: null });
    const done = result("test-one-c", { authenticated: false, success: false, reachable: true, message: null });

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two")],
      startTest: async (credentialId) => {
        calls.push(`start:${credentialId}`);
        return credentialId === "one"
          ? pending
          : result("test-two", {
              status: "failed",
              authenticated: false,
              success: false,
              reachable: false,
              message: null,
            });
      },
      getTest: async (testId) => {
        calls.push(`get:${testId}`);
        return testId === "test-one" ? processing : done;
      },
      wait: async (delayMs) => {
        calls.push(`wait:${delayMs}`);
      },
      onProgress: (item) => {
        calls.push(`progress:${item.credentialId}:${item.phase}`);
        progress.push(item);
      },
      onTerminalResult: (item) => calls.push(`terminal:${item.id}`),
      pollIntervalMs: 7,
      maxPollAttempts: 5,
    });

    expect(run).toEqual({ cancelled: false, processed: 2 });
    expect(calls).toEqual([
      "progress:one:running",
      "start:one",
      "progress:one:running",
      "wait:7",
      "get:test-one",
      "progress:one:running",
      "wait:7",
      "get:test-one-b",
      "progress:one:warning",
      "terminal:test-one-c",
      "progress:two:running",
      "start:two",
      "progress:two:error",
      "terminal:test-two",
    ]);
    expect(progress.map((item) => [item.message, item.result?.id ?? null])).toEqual([
      ["Avvio del test sul worker SISTER.", null],
      ["Verifica in corso sul worker SISTER.", "test-one"],
      ["ok", "test-one-b"],
      ["Portale raggiungibile, autenticazione non confermata.", "test-one-c"],
      ["Avvio del test sul worker SISTER.", null],
      ["Test credenziale SISTER fallito.", "test-two"],
    ]);
  });

  test("times out after the configured poll attempts and continues with the next credential", async () => {
    const pending = result("test-one", { status: "pending", authenticated: null, success: null });
    const getTest = vi.fn().mockResolvedValue(pending);
    const wait = vi.fn().mockResolvedValue(undefined);
    const onTerminalResult = vi.fn();
    const progress: SisterCredentialTestProgress[] = [];

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two")],
      startTest: vi.fn().mockResolvedValueOnce(pending).mockResolvedValueOnce(result("test-two")),
      getTest,
      wait,
      onProgress: (item) => progress.push(item),
      onTerminalResult,
      maxPollAttempts: 2,
    });

    expect(run).toEqual({ cancelled: false, processed: 2 });
    expect(getTest).toHaveBeenCalledTimes(2);
    expect(wait.mock.calls).toEqual([[1500], [1500]]);
    expect(progress.map((item) => [item.credentialId, item.phase])).toEqual([
      ["one", "running"],
      ["one", "running"],
      ["one", "running"],
      ["one", "running"],
      ["one", "error"],
      ["two", "running"],
      ["two", "success"],
    ]);
    expect(progress[4]).toEqual({
      credentialId: "one",
      phase: "error",
      message: "Timeout: il worker non ha concluso il test entro il tempo previsto.",
      result: pending,
    });
    expect(onTerminalResult.mock.calls.map(([item]) => item.id)).toEqual(["test-two"]);
  });

  test("stops without polling when cancelled during the wait of a later credential", async () => {
    const controller = new AbortController();
    const progress: SisterCredentialTestProgress[] = [];
    const getTest = vi.fn();
    const startTest = vi
      .fn()
      .mockResolvedValueOnce(result("test-one"))
      .mockResolvedValueOnce(result("test-two", { status: "pending", authenticated: null, success: null }));

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two"), credential("three")],
      startTest,
      getTest,
      onProgress: (item) => progress.push(item),
      signal: controller.signal,
      wait: async () => controller.abort(),
    });

    expect(run).toEqual({ cancelled: true, processed: 1 });
    expect(startTest.mock.calls).toEqual([["one"], ["two"]]);
    expect(getTest).not.toHaveBeenCalled();
    expect(progress.map((item) => [item.credentialId, item.phase])).toEqual([
      ["one", "running"],
      ["one", "success"],
      ["two", "running"],
      ["two", "running"],
      ["two", "stopped"],
      ["three", "stopped"],
    ]);
    const stoppedMessage = "Test non eseguito: verifica del pool interrotta.";
    expect(progress.slice(-2)).toEqual([
      { credentialId: "two", phase: "stopped", message: stoppedMessage, result: null },
      { credentialId: "three", phase: "stopped", message: stoppedMessage, result: null },
    ]);
  });

  test("handles cancellation raised by a polling request", async () => {
    const controller = new AbortController();
    const progress: SisterCredentialTestProgress[] = [];

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two")],
      startTest: vi
        .fn()
        .mockResolvedValue(result("test-one", { status: "pending", authenticated: null, success: null })),
      getTest: async () => {
        controller.abort();
        throw new Error("aborted poll");
      },
      onProgress: (item) => progress.push(item),
      signal: controller.signal,
      wait: vi.fn().mockResolvedValue(undefined),
    });

    expect(run).toEqual({ cancelled: true, processed: 0 });
    expect(progress.map((item) => [item.credentialId, item.phase])).toEqual([
      ["one", "running"],
      ["one", "running"],
      ["one", "stopped"],
      ["two", "stopped"],
    ]);
  });

  test("reports polling and terminal callback failures as credential errors", async () => {
    const progress: SisterCredentialTestProgress[] = [];

    const run = await testSisterCredentialPool({
      credentials: [credential("one"), credential("two")],
      startTest: async (credentialId) =>
        credentialId === "one"
          ? result("test-one", { status: "pending", authenticated: null, success: null })
          : result("test-two"),
      getTest: async () => {
        throw new Error("poll failed");
      },
      onProgress: (item) => progress.push(item),
      onTerminalResult: () => {
        throw new Error("terminal failed");
      },
      wait: vi.fn().mockResolvedValue(undefined),
    });

    expect(run).toEqual({ cancelled: false, processed: 2 });
    expect(progress.filter((item) => item.phase === "error")).toEqual([
      { credentialId: "one", phase: "error", message: "poll failed", result: null },
      { credentialId: "two", phase: "error", message: "terminal failed", result: null },
    ]);
  });

  test("propagates a failure of the start progress callback without calling the API", async () => {
    const startTest = vi.fn();

    await expect(
      testSisterCredentialPool({
        credentials: [credential("one")],
        startTest,
        getTest: vi.fn(),
        onProgress: () => {
          throw new Error("progress failed");
        },
      }),
    ).rejects.toThrow("progress failed");
    expect(startTest).not.toHaveBeenCalled();
  });

  test("waits on the browser timer for the configured interval", async () => {
    vi.useFakeTimers();
    try {
      const getTest = vi.fn().mockResolvedValue(result("test-one"));
      const promise = testSisterCredentialPool({
        credentials: [credential("one")],
        startTest: vi.fn().mockResolvedValue(
          result("test-one", { status: "pending", authenticated: null, success: null }),
        ),
        getTest,
        onProgress: vi.fn(),
        pollIntervalMs: 200,
      });
      await vi.advanceTimersByTimeAsync(199);
      expect(getTest).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toEqual({ cancelled: false, processed: 1 });
      expect(getTest).toHaveBeenCalledWith("test-one");
    } finally {
      vi.useRealTimers();
    }
  });
});
