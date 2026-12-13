import { request } from "./core";

const PATH = "/presenze/previous-employments";

export type PresenzeEmployeeCode = {
  id: string;
  name: string;
  employee_code: string;
  company_code: string | null;
  birth_date: string | null;
};

export type PresenzeEmploymentProposal = {
  successor: PresenzeEmployeeCode;
  successor_first_punch: string | null;
  candidates: PresenzeEmployeeCode[];
};

export type PresenzeEmploymentLinkInput = {
  previous_id: string;
  successor_id: string;
  ended_on: string;
  successor_started_on: string;
  reason: string;
};

export async function listPresenzeEmploymentProposals(token: string): Promise<PresenzeEmploymentProposal[]> {
  return request<PresenzeEmploymentProposal[]>(`${PATH}/proposals`, { headers: { Authorization: `Bearer ${token}` } });
}

export async function linkPresenzePreviousEmployment(token: string, input: PresenzeEmploymentLinkInput): Promise<void> {
  await request<Record<string, number>>(PATH, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
}
