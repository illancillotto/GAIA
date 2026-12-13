"use client";

import { useMemo, useState } from "react";

import type { MeterReadingImportReportItem } from "./meter-reading-import-report";

export function useMeterReadingImportIssueFilters(item: MeterReadingImportReportItem) {
  const [statusFilter, setStatusFilter] = useState<"all" | "valid" | "warning" | "error">("all");
  const issueRows = useMemo(
    () => item.preview.items.filter((row) => row.validation_status !== "valid" || row.validation_messages.length > 0),
    [item],
  );
  const filteredRows = useMemo(() => {
    if (statusFilter === "all") {
      return issueRows;
    }
    return item.preview.items.filter((row) => row.validation_status === statusFilter);
  }, [item.preview.items, issueRows, statusFilter]);
  const filterCounts = useMemo(
    () => ({
      all: issueRows.length,
      valid: item.preview.items.filter((row) => row.validation_status === "valid").length,
      warning: item.preview.items.filter((row) => row.validation_status === "warning").length,
      error: item.preview.items.filter((row) => row.validation_status === "error").length,
    }),
    [item.preview.items, issueRows],
  );
  return {
    statusFilter,
    setStatusFilter,
    filteredRows,
    filterCounts,
  };
}
