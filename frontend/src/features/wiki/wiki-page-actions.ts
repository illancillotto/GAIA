import { createWikiRequestWithArtifacts } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { buildWikiRequestPayload, captureWikiRequestArtifacts, prepareWikiSupportHref } from "./request-support";
import type { useWikiChat } from "./useWikiChat";
import type { WikiPageState } from "./useWikiPageState";

export function createWikiPageActions(
  { setMyRequests, setRequestSuccessMessage }: WikiPageState,
  { conversationId, messages }: ReturnType<typeof useWikiChat>,
  pathname: string,
  chatContextArticle: string | undefined,
) {
  function supportRequestParams(intent: "help_request" | "bug_report" | "feature_request", answer: string) {
    return { intent, pathname, contextArticle: chatContextArticle, conversationId, messages, assistantAnswer: answer };
  }

  async function handleQuickRequest(intent: "help_request" | "bug_report" | "feature_request", answer: string) {
    const token = getStoredAccessToken();
    if (!token) {
      return;
    }
    const payload = buildWikiRequestPayload({ ...supportRequestParams(intent, answer), sourceChannel: "wiki_page" });
    const artifacts = await captureWikiRequestArtifacts();
    const created = await createWikiRequestWithArtifacts(token, payload, artifacts);
    setMyRequests((current) => [created, ...current.filter((item) => item.id !== created.id)].slice(0, 5));
    setRequestSuccessMessage("Segnalazione registrata nel supporto Wiki.");
  }

  async function handleOpenSupport(intent: "help_request" | "bug_report" | "feature_request", answer: string) {
    const href = await prepareWikiSupportHref(supportRequestParams(intent, answer));
    window.location.href = href;
  }

  return {
    handleQuickRequest,
    handleOpenSupport,
  };
}
