"use client";

import { useParams, usePathname } from "next/navigation";

import { ProtectedPage } from "@/components/app/protected-page";
import { createBatchActions, createBatchCaptchaActions } from "@/components/catasto/batch-detail/batch-detail-actions";
import {
  BatchDetailHero,
  BatchManagementPanel,
  subalternoSuffix,
} from "@/components/catasto/batch-detail/batch-detail-sections";
import {
  useBatchCaptchaImage,
  useBatchDetailLoader,
  useBatchDetailState,
} from "@/components/catasto/batch-detail/use-batch-detail";
import { BatchProgress } from "@/components/catasto/batch-progress";
import { CaptchaDialog } from "@/components/catasto/captcha-dialog";
import { AlertTriangleIcon } from "@/components/ui/icons";

export default function CatastoBatchDetailPage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const batchId = params.id;
  const isElaborazioni = pathname.startsWith("/elaborazioni");
  const state = useBatchDetailState();

  const loader = useBatchDetailLoader(state, batchId);

  const captcha = useBatchCaptchaImage(state);

  const captchaActions = createBatchCaptchaActions(state, loader.loadBatch, captcha.activeCaptchaRequest);

  const actions = createBatchActions(state, loader.loadBatch);

  return (
    <ProtectedPage
      title={isElaborazioni ? "Dettaglio elaborazione" : "Dettaglio batch Catasto"}
      description="Progress realtime, stato per riga e gestione manuale dei CAPTCHA richiesti dal worker."
      breadcrumb={isElaborazioni ? "Elaborazioni / Dettaglio batch" : "Catasto / Batch detail"}
    >
      <BatchDetailHero
        batch={state.batch}
        error={state.error}
        activeCaptchaRequest={captcha.activeCaptchaRequest}
      />

      {state.batch ? (
        <>
          <BatchProgress batch={state.batch} />

          <BatchManagementPanel
            batch={state.batch}
            startBusy={state.startBusy}
            handleStartBatch={actions.handleStartBatch}
            downloadBusy={state.downloadBusy}
            handleDownloadBatch={actions.handleDownloadBatch}
            retryBusy={state.retryBusy}
            handleRetryFailedBatch={actions.handleRetryFailedBatch}
            cancelBusy={state.cancelBusy}
            handleCancelBatch={actions.handleCancelBatch}
          />

          {captcha.activeCaptchaRequest ? (
            <article className="rounded-[28px] border border-amber-200 bg-white p-6 shadow-panel">
              <div className="flex items-start gap-3">
                <div className="rounded-2xl bg-amber-100 p-3 text-amber-700">
                  <AlertTriangleIcon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-lg font-semibold text-gray-900">CAPTCHA attualmente bloccante</p>
                  <p className="mt-2 text-sm leading-6 text-gray-600">
                    {captcha.activeCaptchaRequest.comune} · Fg.{captcha.activeCaptchaRequest.foglio} Part.{captcha.activeCaptchaRequest.particella}
                    {subalternoSuffix(captcha.activeCaptchaRequest.subalterno)}. Inserisci il codice o usa skip per far proseguire il worker secondo la logica backend.
                  </p>
                </div>
              </div>
            </article>
          ) : null}
        </>
      ) : (
        <article className="panel-card">
          <p className="section-copy">Caricamento batch in corso.</p>
        </article>
      )}

      <CaptchaDialog
        busy={state.captchaBusy}
        imageUrl={state.captchaImageUrl}
        open={Boolean(captcha.activeCaptchaRequest)}
        onSkip={captchaActions.handleSkipCaptcha}
        onSolve={captchaActions.handleSolveCaptcha}
        requestLabel={
          captcha.activeCaptchaRequest
            ? `${captcha.activeCaptchaRequest.comune} · Fg.${captcha.activeCaptchaRequest.foglio} Part.${captcha.activeCaptchaRequest.particella}`
            : null
        }
      />
    </ProtectedPage>
  );
}
