"use client";

import type { ChangeEvent } from "react";

import { Badge } from "@/components/ui/badge";

import type { VpnBypassState, VpnBypassViews, VpnBypassWatchlistActions } from "./use-vpn-bypass-data";

type WatchlistPanelProps = Pick<
  VpnBypassState,
  | "formCategory"
  | "setFormCategory"
  | "formRuleMode"
  | "setFormRuleMode"
  | "formMatchType"
  | "setFormMatchType"
  | "formPattern"
  | "setFormPattern"
  | "formLabel"
  | "setFormLabel"
  | "creatingRule"
  | "savingRuleId"
>
  & Pick<VpnBypassViews, "detectRules" | "allowRules">
  & Pick<VpnBypassWatchlistActions, "handleCreateRule" | "handleToggleRule">;

const WATCHLIST_CATEGORY_OPTIONS = [
  { value: "vpn", label: "VPN" },
  { value: "proxy", label: "Proxy" },
  { value: "tor", label: "Tor" },
  { value: "encrypted_dns", label: "Encrypted DNS" },
] as const;

const WATCHLIST_RULE_MODE_OPTIONS = [
  { value: "detect", label: "Detection" },
  { value: "allow", label: "Whitelist" },
] as const;

const WATCHLIST_MATCH_TYPE_OPTIONS = [
  { value: "keyword", label: "Keyword" },
  { value: "domain", label: "Domain" },
  { value: "url", label: "URL" },
  { value: "ip", label: "IP" },
] as const;

function WatchlistSelect({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <select className="form-control" value={value} onChange={onChange}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
}

export function VpnBypassWatchlistPanel({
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
  creatingRule,
  savingRuleId,
  detectRules,
  allowRules,
  handleCreateRule,
  handleToggleRule,
}: WatchlistPanelProps) {
  return (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="section-title">Watchlist</p>
          <p className="section-copy mt-1">Regole amministrabili che alimentano la detection di provider e segnali noti.</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Badge variant="info">{detectRules.length} detect</Badge>
          <Badge variant="success">{allowRules.length} allow</Badge>
        </div>
      </div>
      <div className="mt-4 grid gap-3 rounded-[24px] border border-[#E6F0EA] bg-[#F8FBF8] p-4">
        <WatchlistSelect value={formCategory} onChange={(event) => setFormCategory(event.target.value as "vpn" | "proxy" | "tor" | "encrypted_dns")} options={WATCHLIST_CATEGORY_OPTIONS} />
        <WatchlistSelect value={formRuleMode} onChange={(event) => setFormRuleMode(event.target.value as "detect" | "allow")} options={WATCHLIST_RULE_MODE_OPTIONS} />
        <WatchlistSelect value={formMatchType} onChange={(event) => setFormMatchType(event.target.value as "keyword" | "domain" | "url" | "ip")} options={WATCHLIST_MATCH_TYPE_OPTIONS} />
        <input className="form-control" value={formPattern} onChange={(event) => setFormPattern(event.target.value)} placeholder="Pattern da monitorare" />
        <input className="form-control" value={formLabel} onChange={(event) => setFormLabel(event.target.value)} placeholder="Label operativa opzionale" />
        <button type="button" className="btn-primary" disabled={creatingRule} onClick={() => void handleCreateRule()}>
          {creatingRule ? "Salvataggio..." : "Aggiungi regola"}
        </button>
      </div>
      <div className="mt-4 max-h-[32rem] space-y-3 overflow-y-auto">
        {[...detectRules, ...allowRules].map((rule) => (
          <div key={rule.id} className="rounded-2xl border border-[#E6F0EA] bg-[#FAFCFA] px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-gray-950">{rule.label || rule.pattern}</p>
                <p className="mt-1 text-xs text-gray-500">{rule.category} · {rule.rule_mode === "allow" ? "whitelist" : "detect"} · {rule.match_type}</p>
                <p className="mt-1 break-all text-xs text-gray-600">{rule.pattern}</p>
              </div>
              <div className="flex flex-col items-end gap-2">
                {rule.rule_mode === "allow"
                  ? <Badge variant="success">Allow</Badge>
                  : <Badge variant="info">Detect</Badge>}
              <button
                type="button"
                className="rounded-full border border-[#D9E8DE] bg-white px-3 py-1 text-xs font-medium text-[#1D4E35]"
                disabled={savingRuleId === rule.id}
                onClick={() => void handleToggleRule(rule)}
              >
                {rule.is_active ? "Disattiva" : "Riattiva"}
              </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}
