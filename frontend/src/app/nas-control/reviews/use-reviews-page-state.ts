import { useDeferredValue, useEffect, useMemo, useState } from "react";

import { useDomainData } from "@/hooks/use-domain-data";
import { getReviews } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { Review } from "@/types/api";

type DecisionFilter = "all" | "approved" | "revoked" | "pending";

const decisionOrder: Record<DecisionFilter, number> = {
  pending: 0,
  approved: 1,
  revoked: 2,
  all: 3,
};
const decisionRank = (decision: string) => decisionOrder[decision as DecisionFilter] ?? decisionOrder.all;
export const labelOf = (labels: Map<number, string>, id: number) => labels.get(id) ?? String(id);

export function useReviewsPageState() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [decisionFilter, setDecisionFilter] = useState<DecisionFilter>("all");
  const { users, shares, error: domainError } = useDomainData();

  const deferredSearchTerm = useDeferredValue(searchTerm);

  const userLabelMap = useMemo(
    () => new Map(users.map((user) => [user.id, user.username])),
    [users],
  );

  const shareLabelMap = useMemo(
    () => new Map(shares.map((share) => [share.id, share.name])),
    [shares],
  );

  useEffect(() => {
    async function loadReviews() {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        setReviews(await getReviews(token));
        setError(null);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Errore caricamento review");
      }
    }

    void loadReviews();
  }, []);

  const filteredReviews = useMemo(() => {
    const normalizedSearch = deferredSearchTerm.trim().toLowerCase();

    return [...reviews]
      .filter((review) => {
        if (decisionFilter !== "all" && review.decision !== decisionFilter) return false;

        if (!normalizedSearch) return true;

        return [
          labelOf(userLabelMap, review.nas_user_id),
          labelOf(shareLabelMap, review.share_id),
          review.decision,
          review.note ?? "",
        ].some((value) => value.toLowerCase().includes(normalizedSearch));
      })
      .sort((left, right) => decisionRank(left.decision) - decisionRank(right.decision) || right.id - left.id);
  }, [reviews, deferredSearchTerm, decisionFilter, userLabelMap, shareLabelMap]);

  const pendingCount = reviews.filter((review) => review.decision === "pending").length;
  const approvedCount = reviews.filter((review) => review.decision === "approved").length;
  const revokedCount = reviews.filter((review) => review.decision === "revoked").length;
  const reviewedCount = approvedCount + revokedCount;
  const reviewCoverage =
    reviews.length > 0 ? Math.round((reviewedCount / reviews.length) * 100) : 0;
  const hasActiveFilters = decisionFilter !== "all" || Boolean(searchTerm.trim());

  return {
    reviews,
    error,
    searchTerm,
    setSearchTerm,
    decisionFilter,
    setDecisionFilter,
    domainError,
    userLabelMap,
    shareLabelMap,
    filteredReviews,
    pendingCount,
    approvedCount,
    revokedCount,
    reviewedCount,
    reviewCoverage,
    hasActiveFilters,
  };
}

export type ReviewsPageState = ReturnType<typeof useReviewsPageState>;
