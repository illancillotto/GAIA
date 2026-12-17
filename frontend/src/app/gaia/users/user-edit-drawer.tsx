import { useState } from "react";

import { DrawerTabs } from "./directory-ui";
import { GateMobileCard } from "./operator-links";
import { useUserEditor, type UserEditor } from "./use-user-editor";
import type { Notify } from "./use-users-directory";
import { UserActivityTab } from "./user-activity-tab";
import { UserDrawer } from "./user-drawer";
import { PasswordField, TextField, isPasswordTooShort } from "./user-form-fields";
import { roleLabel, roleTone, type ModuleOption, type UserRow } from "./user-model";
import { UserModulesTab } from "./user-modules-tab";
import { GaiaRoleField } from "@/components/accessi/gaia-role-field";
import { UserQgisDesktopAccessPanel } from "@/components/app/user-qgis-desktop-access-panel";
import { UserMapsChecklist } from "@/components/gis/user-maps-checklist";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { assignableRoles, canEditUserSectionPermissions, userManagementAccess } from "@/lib/user-management-policy";
import type { ApplicationUser, CurrentUser, SectionResponse } from "@/types/api";

export type EditTab = "profile" | "modules" | "activity" | "maps" | "links";

const tabs: { value: EditTab; label: string }[] = [
  { value: "profile", label: "Profilo" },
  { value: "modules", label: "Moduli e permessi" },
  { value: "activity", label: "Attività" },
  { value: "maps", label: "Mappe" },
  { value: "links", label: "Collegamenti" },
];

function UserHeading({ user }: { user: ApplicationUser }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar label={user.username} />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-lg font-semibold text-gray-900">{user.full_name || user.username}</h2>
        <p className="truncate text-sm text-gray-500">{user.full_name ? `${user.username} · ` : ""}{user.email}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Badge variant={roleTone(user.role)}>{roleLabel(user.role)}</Badge>
        <Badge variant={user.is_active ? "success" : "neutral"}>{user.is_active ? "Attivo" : "Inattivo"}</Badge>
      </div>
    </div>
  );
}

function ProfileTab({ editor, currentUser }: { editor: UserEditor; currentUser: CurrentUser | null }) {
  const { form, update } = editor;
  return (
    <div className="space-y-6">
      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-gray-100 bg-gray-50/60 p-4">
        <input aria-label="Account attivo" className="h-4 w-4 accent-[#1D4E35]" type="checkbox" checked={form.isActive} onChange={(event) => update({ isActive: event.target.checked })} />
        <span>
          <span className="block text-sm font-medium text-gray-800">Account attivo</span>
          <span className="block text-xs text-gray-500">Se lo disattivi, l&apos;utente non può più entrare in GAIA.</span>
        </span>
      </label>
      <div className="grid gap-4 lg:grid-cols-12">
        <TextField label="Email" type="email" value={form.email} autoComplete="off" onChange={(email) => update({ email })} />
        <GaiaRoleField value={form.role} options={assignableRoles(currentUser)} canAssignSuperAdmin={currentUser?.role === "super_admin"} onChange={(role) => update({ role })} />
        <PasswordField label="Nuova password" value={form.password} placeholder="Lascia vuoto per non cambiarla" onChange={(password) => update({ password })} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-5">
        <p className="max-w-sm text-sm text-gray-500">Non riesce a entrare? Mandagli un link per impostare la password.</p>
        <button className="btn-secondary" type="button" disabled={editor.busy} onClick={() => void editor.sendInvite()}>Invia email di accesso</button>
      </div>
    </div>
  );
}

function EditFooter({ editor }: { editor: UserEditor }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-gray-500">{editor.dirty ? "Modifiche non salvate" : "Tutto salvato"}</p>
      <div className="flex gap-2">
        <button className="btn-secondary" type="button" disabled={!editor.dirty || editor.busy} onClick={editor.reset}>Annulla</button>
        <button className="btn-primary" type="button" disabled={!editor.dirty || editor.busy || isPasswordTooShort(editor.form.password)} onClick={() => void editor.save()}>
          {editor.busy ? "Salvataggio..." : "Salva modifiche"}
        </button>
      </div>
    </div>
  );
}

type EditDrawerProps = {
  row: UserRow;
  initialTab: EditTab;
  currentUser: CurrentUser | null;
  modules: ModuleOption[];
  sections: SectionResponse[];
  reload: (token: string) => Promise<void>;
  notify: Notify;
  onClose: () => void;
};

export function UserEditDrawer({ row: { user, presence }, initialTab, currentUser, modules, sections, reload, notify, onClose }: EditDrawerProps) {
  const [tab, setTab] = useState(initialTab);
  const editor = useUserEditor({ user, canEditPermissions: canEditUserSectionPermissions(currentUser, user), reload, notify });
  const { canManageQgis: canManageMaps } = userManagementAccess(currentUser);
  const visibleTabs = canManageMaps ? tabs : tabs.filter(({ value }) => value !== "maps");
  const panels = {
    profile: <ProfileTab editor={editor} currentUser={currentUser} />,
    modules: <UserModulesTab editor={editor} modules={modules} sections={sections} />,
    activity: <UserActivityTab user={user} presence={presence} />,
    maps: canManageMaps ? (
      <div className="space-y-6">
        <UserMapsChecklist user={user} />
        <UserQgisDesktopAccessPanel user={user} />
      </div>
    ) : null,
    links: <GateMobileCard user={user} currentUser={currentUser} />,
  };
  return (
    <UserDrawer label={`Scheda di ${user.username}`} heading={<UserHeading user={user} />} dirty={editor.dirty} onClose={onClose} footer={<EditFooter editor={editor} />}>
      <DrawerTabs tabs={visibleTabs} active={tab} panels={panels} onSelect={setTab} />
    </UserDrawer>
  );
}
