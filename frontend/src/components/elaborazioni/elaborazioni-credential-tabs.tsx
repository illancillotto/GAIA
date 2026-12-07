"use client";

import { useEffect, useState, type ComponentType } from "react";

import { StepCredentialSettings } from "@/components/elaborazioni/step/step-credential-settings";
import { useAppShellContext } from "@/components/layout/app-shell-context";
import { InazHrCredential } from "@/components/presenze/inaz-hr-credential";
import { PresenzeCredentialVault } from "@/components/presenze/presenze-credential-vault";

import styles from "@/components/presenze/inaz-credentials.module.css";

export type ElaborazioniCredentialTab = "sister" | "whitecompany" | "capacitas" | "presenze" | "step";

type CredentialTab = {
  id: ElaborazioniCredentialTab;
  label: string;
  hash?: string;
  panel?: ComponentType;
  superAdminOnly?: boolean;
};

function PresenzeCredentialSettings() {
  return <div className={styles.layout}><InazHrCredential /><PresenzeCredentialVault /></div>;
}

const CREDENTIAL_TABS: CredentialTab[] = [
  { id: "sister", label: "SISTER" },
  { id: "whitecompany", label: "WhiteCompany" },
  { id: "capacitas", label: "Capacitas" },
  { id: "presenze", label: "Presenze INAZ", hash: "#credenziali-inaz", panel: PresenzeCredentialSettings },
  { id: "step", label: "STEP", hash: "#credenziali-step", panel: StepCredentialSettings, superAdminOnly: true },
];

function useVisibleCredentialTabs(): CredentialTab[] {
  const { currentUser } = useAppShellContext();
  return CREDENTIAL_TABS.filter((tab) => !tab.superAdminOnly || currentUser?.role === "super_admin");
}

export function useOpenSection(initial = true): readonly [boolean, () => void] {
  const [open, setOpen] = useState(initial);
  function toggle() {
    setOpen((current) => !current);
  }
  return [open, toggle];
}

export function useElaborazioniCredentialTab(): readonly [
  ElaborazioniCredentialTab,
  (tab: ElaborazioniCredentialTab) => void,
] {
  const [activeTab, setActiveTab] = useState<ElaborazioniCredentialTab>("sister");
  useEffect(() => {
    setActiveTab(CREDENTIAL_TABS.find((tab) => tab.hash === window.location.hash)?.id ?? "sister");
  }, []);
  return [activeTab, setActiveTab];
}

export function selectCredentialTab(
  tab: ElaborazioniCredentialTab,
  onChange: (tab: ElaborazioniCredentialTab) => void,
): void {
  onChange(tab);
  const nextUrl = CREDENTIAL_TABS.find((item) => item.id === tab)?.hash ?? window.location.pathname + window.location.search;
  window.history.replaceState(null, "", nextUrl);
}

export function ElaborazioniCredentialTabs({
  activeTab,
  embedded,
  onChange,
}: {
  activeTab: ElaborazioniCredentialTab;
  embedded: boolean;
  onChange: (tab: ElaborazioniCredentialTab) => void;
}) {
  const tabs = useVisibleCredentialTabs();
  const Panel = tabs.find((tab) => tab.id === activeTab)?.panel;
  return (
    <>
      <div className={`flex flex-wrap rounded-[22px] border border-[#d9dfd6] bg-white shadow-panel ${embedded ? "gap-2 p-2" : "gap-2.5 p-2.5"}`}>
        {tabs.map((tab) => (
          <button
            className="rounded-2xl bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-100 aria-pressed:bg-[#1D4E35] aria-pressed:text-white"
            id={tab.hash?.slice(1)}
            aria-pressed={activeTab === tab.id}
            key={tab.id}
            onClick={() => selectCredentialTab(tab.id, onChange)}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
      {Panel ? <Panel /> : null}
    </>
  );
}
