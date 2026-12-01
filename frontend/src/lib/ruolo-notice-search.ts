/** Carry the saved notice number back to the delivery workspace. */
export function initialNoticeSearch(limit: number) {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("q")?.slice(0, limit) ?? "";
}

export function initialPosteNoticeFilters() {
  const q = initialNoticeSearch(120);
  return { q, year: q ? "" : "2021", account: "all", stage: "all", page: 1 } as const;
}
