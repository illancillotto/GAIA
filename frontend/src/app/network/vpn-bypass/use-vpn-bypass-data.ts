"use client";

import { useEffect, useMemo, useState } from "react";

import {
  createNetworkDetectionWatchlistRule,
  getNetworkAlerts,
  getNetworkDetectionWatchlist,
  getNetworkVpnBypassArpTimeline,
  getNetworkVpnBypassSummary,
  listNetworkTrackedSubjects,
  updateNetworkDetectionWatchlistRule,
} from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type {
  NetworkAlert,
  NetworkArpTimelineItem,
  NetworkDetectionWatchlistRule,
  NetworkTrackedSubject,
  NetworkVpnBypassSummary,
} from "@/types/api";

import { subjectRiskCounters, suspiciousCountForRisk } from "./vpn-bypass-helpers";

export type VpnBypassState = ReturnType<typeof useVpnBypassState>;
export type VpnBypassViews = ReturnType<typeof useVpnBypassViews>;
export type VpnBypassExportActions = ReturnType<typeof createVpnBypassExportActions>;
export type VpnBypassWatchlistActions = ReturnType<typeof createVpnBypassWatchlistActions>;

export function useVpnBypassState() {
  const [subjects, setSubjects] = useState<NetworkTrackedSubject[]>([]);
  const [alerts, setAlerts] = useState<NetworkAlert[]>([]);
  const [watchlist, setWatchlist] = useState<NetworkDetectionWatchlistRule[]>([]);
  const [arpTimeline, setArpTimeline] = useState<NetworkArpTimelineItem[]>([]);
  const [summary, setSummary] = useState<NetworkVpnBypassSummary | null>(null);
  const [riskFilter, setRiskFilter] = useState<"" | "vpn" | "proxy" | "tor" | "dns">("");
  const [trackingScope, setTrackingScope] = useState<"all" | "tracked" | "untracked">("all");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingRuleId, setSavingRuleId] = useState<number | null>(null);
  const [creatingRule, setCreatingRule] = useState(false);
  const [formCategory, setFormCategory] = useState<"vpn" | "proxy" | "tor" | "encrypted_dns">("vpn");
  const [formRuleMode, setFormRuleMode] = useState<"detect" | "allow">("detect");
  const [formMatchType, setFormMatchType] = useState<"keyword" | "domain" | "url" | "ip">("keyword");
  const [formPattern, setFormPattern] = useState("");
  const [formLabel, setFormLabel] = useState("");
  const [trackingModalSubject, setTrackingModalSubject] = useState<NetworkTrackedSubject | null>(null);

  return {
    subjects,
    setSubjects,
    alerts,
    setAlerts,
    watchlist,
    setWatchlist,
    arpTimeline,
    setArpTimeline,
    summary,
    setSummary,
    riskFilter,
    setRiskFilter,
    trackingScope,
    setTrackingScope,
    loadError,
    setLoadError,
    savingRuleId,
    setSavingRuleId,
    creatingRule,
    setCreatingRule,
    formCategory,
    setFormCategory,
    formRuleMode,
    setFormRuleMode,
    formMatchType,
    setFormMatchType,
    formPattern,
    setFormPattern,
    formLabel,
    setFormLabel,
    trackingModalSubject,
    setTrackingModalSubject,
  };
}

// I setter arrivano da useVpnBypassState: sono restituiti da useState e stabili, per questo compaiono nelle deps
// dell effect accanto a token, unica dep dell originale.
export function useVpnBypassLoader(
  token: string,
  {
    setSummary,
    setSubjects,
    setAlerts,
    setWatchlist,
    setArpTimeline,
    setLoadError,
  }: VpnBypassState,
) {
  useEffect(() => {
    async function load() {
      try {
        const [summaryResponse, trackedSubjects, alertItems, watchlistItems, arpTimelineItems] = await Promise.all([
          getNetworkVpnBypassSummary(token, { windowHours: 168 }),
          listNetworkTrackedSubjects(token, { windowHours: 168, includeInactive: false, includeInferred: true }),
          getNetworkAlerts(token),
          getNetworkDetectionWatchlist(token),
          getNetworkVpnBypassArpTimeline(token, { windowHours: 168, limit: 10 }),
        ]);
        setSummary(summaryResponse);
        setSubjects(trackedSubjects);
        setAlerts(
          alertItems.filter((item) =>
            item.alert_type === "VPN_BYPASS_SUSPECTED"
            || item.alert_type === "VPN_BYPASS_TRANSIENT_DEVICE"
            || item.alert_type === "ARP_EPHEMERAL_DEVICE"
            || item.alert_type === "ARP_MAC_CHANGE_SUSPECTED"
            || item.alert_type === "ARP_IP_ROTATION_SUSPECTED",
          ),
        );
        setWatchlist(watchlistItems);
        setArpTimeline(arpTimelineItems);
        setLoadError(null);
      } catch (error) {
        setLoadError(errorMessageOr(error, "Errore caricamento console bypass"));
      }
    }
    void load();
  }, [token, setSummary, setSubjects, setAlerts, setWatchlist, setArpTimeline, setLoadError]);
}

export function useVpnBypassViews({
  subjects,
  riskFilter,
  watchlist,
  arpTimeline,
  alerts,
}: VpnBypassState) {
  const suspiciousSubjects = useMemo(() => {
    return subjects
      .filter((subject) => suspiciousCountForRisk(subject, riskFilter) > 0)
      .sort((left, right) => {
        const leftTrackedRank = left.device_id !== null ? 0 : 1;
        const rightTrackedRank = right.device_id !== null ? 0 : 1;
        if (leftTrackedRank !== rightTrackedRank) {
          return leftTrackedRank - rightTrackedRank;
        }
        return suspiciousCountForRisk(right, riskFilter) - suspiciousCountForRisk(left, riskFilter);
      });
  }, [riskFilter, subjects]);
  const trackedSuspiciousSubjects = useMemo(
    () => suspiciousSubjects.filter((subject) => subject.device_id !== null),
    [suspiciousSubjects],
  );
  const untrackedSuspiciousSubjects = useMemo(
    () => suspiciousSubjects.filter((subject) => subject.device_id === null),
    [suspiciousSubjects],
  );
  const detectRules = useMemo(() => watchlist.filter((item) => item.rule_mode === "detect"), [watchlist]);
  const allowRules = useMemo(() => watchlist.filter((item) => item.rule_mode === "allow"), [watchlist]);
  const suspiciousArpTimeline = useMemo(
    () => arpTimeline.filter((item) => item.suspicious_reasons.length > 0 || item.rapid_reappearances > 0),
    [arpTimeline],
  );
  const openBypassAlerts = useMemo(
    () => alerts.filter((item) => item.status === "open"),
    [alerts],
  );
  const subjectByDeviceId = useMemo(
    () =>
      new Map(
        subjects.filter((subject) => subject.device_id !== null).map((subject) => [subject.device_id as number, subject]),
      ),
    [subjects],
  );
  const topSuspiciousSubject = suspiciousSubjects[0] ?? null;

  return {
    suspiciousSubjects,
    trackedSuspiciousSubjects,
    untrackedSuspiciousSubjects,
    detectRules,
    allowRules,
    suspiciousArpTimeline,
    openBypassAlerts,
    subjectByDeviceId,
    topSuspiciousSubject,
  };
}

export function createVpnBypassExportActions({ suspiciousSubjects }: VpnBypassViews) {
  function handleExportCsv() {
    const rows = [
      ["subject_id", "entity_type", "label", "value", "suspicious_events", "vpn_events", "proxy_events", "tor_events", "encrypted_dns_events", "top_tags"].join(","),
      ...suspiciousSubjects.map((subject) =>
        [
          subject.id,
          subject.entity_type,
          `"${(subject.resolved_label || "").replaceAll('"', '""')}"`,
          `"${(subject.value || "").replaceAll('"', '""')}"`,
          subject.activity_summary?.suspicious_events ?? 0,
          ...subjectRiskCounters(subject).map((counter) => counter.value),
          `"${(subject.activity_summary?.top_detection_tags ?? []).join(" | ").replaceAll('"', '""')}"`,
        ].join(","),
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "network-vpn-bypass-report.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return {
    handleExportCsv,
  };
}

export function createVpnBypassWatchlistActions(
  token: string,
  {
    setSavingRuleId,
    setWatchlist,
    setLoadError,
    formPattern,
    setCreatingRule,
    formCategory,
    formRuleMode,
    formMatchType,
    formLabel,
    setFormPattern,
    setFormLabel,
    setFormRuleMode,
  }: VpnBypassState,
) {
  async function handleToggleRule(rule: NetworkDetectionWatchlistRule) {
    setSavingRuleId(rule.id);
    try {
      const updated = await updateNetworkDetectionWatchlistRule(token, rule.id, { is_active: !rule.is_active });
      setWatchlist((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore aggiornamento watchlist"));
    } finally {
      setSavingRuleId(null);
    }
  }

  async function handleCreateRule() {
    if (!formPattern.trim()) {
      setLoadError("Inserisci un pattern watchlist.");
      return;
    }
    setCreatingRule(true);
    try {
      const created = await createNetworkDetectionWatchlistRule(token, {
        category: formCategory,
        rule_mode: formRuleMode,
        match_type: formMatchType,
        pattern: formPattern.trim(),
        label: formLabel.trim() || null,
        is_active: true,
      });
      setWatchlist((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setFormPattern("");
      setFormLabel("");
      setFormRuleMode("detect");
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore creazione regola watchlist"));
    } finally {
      setCreatingRule(false);
    }
  }

  return {
    handleToggleRule,
    handleCreateRule,
  };
}
