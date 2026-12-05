const roles = {
  heir: "Erede",
  coobligor: "Coobbligato",
  new_holder: "Nuovo intestatario",
};

export type NoticeRole = keyof typeof roles;

export function NoticeRoleOptions() {
  return <>{Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</>;
}
