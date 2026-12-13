"use client";

import { useRef, useState } from "react";
import { updatePresenzeDailyRecord } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { PresenzeDailyRecord } from "@/types/api";

type Props = {
  record: PresenzeDailyRecord;
  disabled: boolean;
  onSaved: (record: PresenzeDailyRecord) => void;
};

function manualVoucherPermissions(record: PresenzeDailyRecord, disabled: boolean) {
  const hasPresence = (record.punches ?? []).some(punch => Boolean(punch.entry_time || punch.exit_time));
  const canChange = (enabled: boolean) => !disabled && (!enabled || hasPresence);
  return { hasPresence, canChange };
}

function useManualVoucherUpdate(
  recordId: PresenzeDailyRecord["id"],
  canChange: (enabled: boolean) => boolean,
  onSaved: Props["onSaved"],
) {
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function toggle(enabled: boolean) {
    const token = getStoredAccessToken();
    if (!token || busy.current || !canChange(enabled)) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      onSaved(await updatePresenzeDailyRecord(token, recordId, { meal_voucher_manual: enabled }));
    } catch (cause) {
      setError(errorMessageOr(cause, "Buono pasto non salvato"));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return { saving, error, toggle };
}

export function MealVoucherControl({ record, disabled, onSaved }: Props) {
  const { hasPresence, canChange } = manualVoucherPermissions(record, disabled);
  const { saving, error, toggle } = useManualVoucherUpdate(record.id, canChange, onSaved);
  return <div className="rounded border p-2 text-sm">
    <p>Buono pasto: {record.meal_voucher_count ?? 0} · {record.meal_voucher_sources?.join(" + ") || "non riconosciuto"}</p>
    <label>
      <input
        type="checkbox"
        aria-label="Buono pasto manuale"
        checked={record.meal_voucher_manual === true}
        disabled={saving || !canChange(!record.meal_voucher_manual)}
        onChange={event => void toggle(event.target.checked)}
      /> Buono pasto manuale
    </label>
    {!hasPresence && <p>Assenza di timbrature: puoi solo rimuovere il buono manuale.</p>}
    {saving && <p role="status">Salvataggio…</p>}
    {error && <p role="alert">{error}</p>}
    {record.meal_voucher_automatic && <p className="text-xs">Il buono automatico rimane riconosciuto anche rimuovendo quello manuale.</p>}
  </div>;
}
