import { useEffect, useState } from "react";

import {
  buildSectionDraftFromOverrides, computeSectionOverrideChanges, hasUnsavedSectionDraftChanges, type SectionOverrideValue,
} from "./section-permissions";
import { useSessionAction, type Notify } from "./use-users-directory";
import { formForUser, formPayload, isSameForm, type UserForm } from "./user-model";
import {
  deleteApplicationUserPermissionOverride, getApplicationUserPermissions, sendApplicationUserInvite, updateApplicationUser,
  updateApplicationUserPermissions,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { ApplicationUser, UserPermissionsAdminView } from "@/types/api";

type SectionDraft = Record<number, SectionOverrideValue>;

async function savePermissions(token: string, userId: number, draft: SectionDraft, overrides: UserPermissionsAdminView["overrides"]) {
  const { toDelete, toUpsert } = computeSectionOverrideChanges(draft, overrides);
  await Promise.all(toDelete.map((sectionId) => deleteApplicationUserPermissionOverride(token, userId, sectionId)));
  return toUpsert.length > 0
    ? updateApplicationUserPermissions(token, userId, toUpsert)
    : getApplicationUserPermissions(token, userId);
}

function useUserPermissions(user: ApplicationUser) {
  const [permissions, setPermissions] = useState<UserPermissionsAdminView | null>(null);
  const [draft, setDraft] = useState<SectionDraft>({});
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  function apply(view: UserPermissionsAdminView) {
    setPermissions(view);
    setDraft(buildSectionDraftFromOverrides(view.overrides));
    setStatus("ready");
  }

  useEffect(() => {
    let cancelled = false;
    const token = getStoredAccessToken();
    if (!token) {
      setStatus("error");
      return;
    }
    setStatus("loading");
    getApplicationUserPermissions(token, user.id)
      .then((view) => { if (!cancelled) apply(view); })
      .catch(() => { if (!cancelled) setStatus("error"); });
    return () => { cancelled = true; };
  }, [user]);

  const overrides = permissions?.overrides ?? [];
  const sectionIds = [...new Set([...Object.keys(draft).map(Number), ...overrides.map((item) => item.section_id)])];
  const dirty = hasUnsavedSectionDraftChanges({ sectionIds, draft, overrides });
  return { permissions, overrides, draft, setDraft, apply, dirty, status };
}

type UserEditorOptions = {
  user: ApplicationUser;
  canEditPermissions: boolean;
  reload: (token: string) => Promise<void>;
  notify: Notify;
};

export function useUserEditor({ user, canEditPermissions, reload, notify }: UserEditorOptions) {
  const [form, setForm] = useState(() => formForUser(user));
  const { permissions, overrides, draft, setDraft, apply, dirty: permissionsDirty, status } = useUserPermissions(user);
  const { busy, run } = useSessionAction(notify);
  const formDirty = !isSameForm(form, formForUser(user));

  useEffect(() => setForm(formForUser(user)), [user]);

  return {
    user, form, draft, permissions, busy, canEditPermissions,
    permissionsLoading: status === "loading",
    permissionsError: status === "error",
    dirty: formDirty || permissionsDirty,
    update: (changes: Partial<UserForm>) => setForm((current) => ({ ...current, ...changes })),
    setModule: (moduleKey: string, enabled: boolean) =>
      setForm((current) => ({ ...current, modules: { ...current.modules, [moduleKey]: enabled } })),
    setSection: (sectionId: number, value: SectionOverrideValue) => setDraft((current) => ({ ...current, [sectionId]: value })),
    reset: () => {
      setForm(formForUser(user));
      setDraft(buildSectionDraftFromOverrides(overrides));
    },
    save: () => run(async (token) => {
      if (permissionsDirty) apply(await savePermissions(token, user.id, draft, overrides));
      if (formDirty) await updateApplicationUser(token, user.id, formPayload(form));
      await reload(token);
      return `Modifiche a ${user.username} salvate.`;
    }, "Salvataggio non riuscito"),
    sendInvite: () => run(async (token) => {
      const { email } = await sendApplicationUserInvite(token, user.id);
      return `Email di accesso inviata a ${email}.`;
    }, "Invio email non riuscito"),
  };
}

export type UserEditor = ReturnType<typeof useUserEditor>;
