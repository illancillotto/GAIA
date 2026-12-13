import { useState } from "react";

import { DrawerTabs } from "../directory-ui";
import { UserDrawer } from "../user-drawer";
import type { ModuleAccess, OperatorRow } from "./operator-model";
import { NetworkTab, PresenzeTab, SummaryTab, VehiclesTab } from "./operator-tabs";
import { useOperatorBundle, type LinkResolver } from "./use-operators";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { OperatorAssets } from "@/features/dotazioni/OperatorAssets";

type OperatorTab = "summary" | "presenze" | "vehicles" | "assets" | "network";

const tabs: { value: OperatorTab; label: string }[] = [
  { value: "summary", label: "Riepilogo" },
  { value: "presenze", label: "Giornaliere" },
  { value: "vehicles", label: "Mezzi" },
  { value: "assets", label: "Dotazioni" },
  { value: "network", label: "Rete" },
];

function OperatorHeading({ row: { operator, name, role } }: { row: OperatorRow }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar label={name} />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-lg font-semibold text-gray-900">{name}</h2>
        <p className="truncate text-sm text-gray-500">{role} · WhiteCompany {operator.wc_id}</p>
      </div>
      <Badge variant={operator.enabled ? "success" : "neutral"}>{operator.enabled ? "Attivo" : "Disabilitato"}</Badge>
    </div>
  );
}

type OperatorDrawerProps = { row: OperatorRow; access: ModuleAccess; resolveLinks: LinkResolver; onClose: () => void };

export function OperatorDrawer({ row, access, resolveLinks, onClose }: OperatorDrawerProps) {
  const [tab, setTab] = useState<OperatorTab>("summary");
  const { bundle, error } = useOperatorBundle(row.operator.id, resolveLinks);
  return (
    <UserDrawer label={`Scheda di ${row.name}`} heading={<OperatorHeading row={row} />} onClose={onClose}>
      {error ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</p> : null}
      {!error && !bundle ? <p className="py-10 text-center text-sm text-gray-500" role="status">Caricamento scheda...</p> : null}
      {bundle ? (
        <DrawerTabs
          tabs={tabs}
          active={tab}
          onSelect={setTab}
          panels={{
            summary: <SummaryTab row={row} bundle={bundle} access={access} />,
            presenze: <PresenzeTab bundle={bundle} access={access} />,
            vehicles: <VehiclesTab bundle={bundle} />,
            assets: <OperatorAssets userId={bundle.detail.operator.gaia_user_id} />,
            network: <NetworkTab bundle={bundle} access={access} />,
          }}
        />
      ) : null}
    </UserDrawer>
  );
}
