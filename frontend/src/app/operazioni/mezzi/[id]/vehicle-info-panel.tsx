import { OperazioniCollectionPanel, OperazioniInfoGrid } from "@/components/operazioni/collection-layout";

import { fmtDate, fmtNum } from "./vehicle-format";

export interface VehicleDetail {
  id: string;
  code: string;
  name: string;
  vehicle_type: string;
  plate_number: string | null;
  asset_tag: string | null;
  brand: string | null;
  model: string | null;
  fuel_type: string | null;
  current_status: string;
  has_gps_device: boolean;
  gps_provider_code: string | null;
  autodoc_url: string | null;
  autodoc_title: string | null;
  autodoc_data: Record<string, string> | null;
  autodoc_synced_at: string | null;
  autodoc_sync_error: string | null;
  is_active: boolean;
  current_assignment: {
    assignment_target_type?: string | null;
    operator_user_id?: number | null;
    team_id?: string | null;
    start_at?: string | null;
  } | null;
  last_odometer_km: number | null;
  created_at: string;
  updated_at: string;
}

function fmtNullable(value: string | null | undefined) {
  if (!value || !String(value).trim()) return "—";
  return value;
}

export function VehicleInfoPanel({ vehicle, statusLabel }: { vehicle: VehicleDetail; statusLabel: string }) {
  return (
    <OperazioniCollectionPanel
      title="Scheda mezzo"
      description="Dati anagrafici e operativi del veicolo recuperati dal catalogo mezzi."
      count={11}
    >
      <OperazioniInfoGrid
        items={[
          { label: "Codice", value: vehicle.code },
          { label: "Targa", value: fmtNullable(vehicle.plate_number) },
          { label: "Asset tag", value: fmtNullable(vehicle.asset_tag) },
          { label: "Tipo", value: vehicle.vehicle_type },
          { label: "Marca / Modello", value: [vehicle.brand, vehicle.model].filter(Boolean).join(" ") || "—" },
          { label: "Carburante", value: fmtNullable(vehicle.fuel_type) },
          { label: "Stato", value: statusLabel },
          { label: "Attivo", value: vehicle.is_active ? "Si" : "No" },
          { label: "GPS", value: vehicle.has_gps_device ? "Si" : "No" },
          { label: "Codice GPS", value: fmtNullable(vehicle.gps_provider_code) },
          {
            label: "Ultimo contachilometri",
            value: vehicle.last_odometer_km != null ? `${fmtNum(String(vehicle.last_odometer_km), 0)} km` : "—",
          },
          {
            label: "Assegnazione corrente",
            value: vehicle.current_assignment
              ? `${vehicle.current_assignment.assignment_target_type === "team" ? "Team" : "Operatore"} · dal ${vehicle.current_assignment.start_at ? fmtDate(vehicle.current_assignment.start_at) : "—"}`
              : "Nessuna",
          },
          { label: "Creato il", value: fmtDate(vehicle.created_at) },
          { label: "Ultimo aggiornamento", value: fmtDate(vehicle.updated_at) },
        ]}
      />
    </OperazioniCollectionPanel>
  );
}
