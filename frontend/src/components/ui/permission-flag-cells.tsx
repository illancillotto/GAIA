import type { EffectivePermission } from "@/types/api";

type PermissionFlagCellsProps = {
  permission: EffectivePermission;
};

export function PermissionFlagCells({ permission }: PermissionFlagCellsProps) {
  return (
    <>
      <td>{permission.can_read ? "✓" : "—"}</td>
      <td>{permission.can_write ? "✓" : "—"}</td>
      <td>{permission.is_denied ? "✗" : "—"}</td>
    </>
  );
}
