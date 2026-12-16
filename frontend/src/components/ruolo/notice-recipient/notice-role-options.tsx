export const NOTICE_ROLES = {
  heir: "Erede",
  coobligor: "Coobbligato",
  new_holder: "Nuovo intestatario",
};

export type NoticeRole = keyof typeof NOTICE_ROLES;

export function NoticeRoleOptions() {
  return <>{Object.entries(NOTICE_ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</>;
}
