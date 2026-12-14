import { request } from "@/lib/api";
import type {
  RegisteredMailCategoryRequest,
  RegisteredMailCategoryResponse,
  RegisteredMailSummary,
} from "@/types/registered-mail-category";
import type {
  RuoloTributiRegisteredMailAssociationRequest,
  RuoloTributiRegisteredMailResponse,
} from "@/types/ruolo";
import type { RegisteredMailCampaignPreview, RegisteredMailReviewEvidence } from "@/types/registered-mail-campaign";
import type { AttiMailList, AttiMailSummary } from "@/types/registered-mail-atti";

export async function getRegisteredMailCampaignPreview(token: string, createdBefore: string): Promise<RegisteredMailCampaignPreview> {
  return request<RegisteredMailCampaignPreview>(`/ruolo/tributi/raccomandate/campaign-preview?created_before=${encodeURIComponent(createdBefore)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function checkRegisteredMailReferences(
  token: string, mailId: string, ref2022: string, ref2023: string,
): Promise<{ verified: boolean; reason: string }> {
  return request<{ verified: boolean; reason: string }>(`/ruolo/tributi/raccomandate/${mailId}/reference-check`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ref_2022: ref2022, ref_2023: ref2023 }),
  });
}

export async function getTributiRegisteredMailSummary(token: string): Promise<RegisteredMailSummary> {
  return request<RegisteredMailSummary>("/ruolo/tributi/raccomandate/summary", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function updateTributiRegisteredMailAssociation(
  token: string,
  mailId: string,
  payload: RuoloTributiRegisteredMailAssociationRequest & { review_evidence?: RegisteredMailReviewEvidence },
): Promise<RuoloTributiRegisteredMailResponse> {
  return request<RuoloTributiRegisteredMailResponse>(`/ruolo/tributi/raccomandate/${mailId}/association`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function updateRegisteredMailCategory(
  token: string,
  payload: RegisteredMailCategoryRequest,
): Promise<RegisteredMailCategoryResponse> {
  return request<RegisteredMailCategoryResponse>("/ruolo/tributi/raccomandate/category", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

const ATTI_2023 = "/ruolo/tributi/raccomandate/atti-2023";

/** Read-only letters of the 2023 acts: the search starts from the third character. */
export async function listAttiRegisteredMails(
  token: string, params: { q?: string; page: number; page_size: number },
): Promise<AttiMailList> {
  const qs = new URLSearchParams({ page: String(params.page), page_size: String(params.page_size) });
  if (params.q) qs.set("q", params.q);
  return request<AttiMailList>(`${ATTI_2023}?${qs}`, { headers: { Authorization: `Bearer ${token}` } });
}

export async function getAttiRegisteredMailSummary(token: string): Promise<AttiMailSummary> {
  return request<AttiMailSummary>(`${ATTI_2023}/summary`, { headers: { Authorization: `Bearer ${token}` } });
}
