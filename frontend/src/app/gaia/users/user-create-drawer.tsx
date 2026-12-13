import { useState } from "react";

import type { Notify } from "./use-users-directory";
import { errorMessage, useSessionAction } from "./use-users-directory";
import { UserDrawer } from "./user-drawer";
import { PasswordField, TextField, isPasswordTooShort } from "./user-form-fields";
import { emptyForm, formPayload, isSameForm, type ModuleOption, type UserForm } from "./user-model";
import { ModuleRow } from "./user-modules-tab";
import { GaiaRoleField } from "@/components/accessi/gaia-role-field";
import { createApplicationUser, sendApplicationUserInvite } from "@/lib/api";
import { cn } from "@/lib/cn";
import { assignableRoles } from "@/lib/user-management-policy";
import type { ApplicationUser, CurrentUser } from "@/types/api";

type FirstAccess = "invite" | "password";

const firstAccessOptions: { value: FirstAccess; title: string; hint: string }[] = [
  { value: "invite", title: "Invia email di attivazione", hint: "L'utente sceglie la password dal link ricevuto." },
  { value: "password", title: "Imposto io la password", hint: "Nessuna email: comunica tu le credenziali." },
];

function FirstAccessField({ value, onChange }: { value: FirstAccess; onChange: (value: FirstAccess) => void }) {
  return (
    <fieldset className="lg:col-span-12">
      <legend className="text-sm font-medium text-gray-700">Primo accesso</legend>
      <div className="mt-1 grid gap-3 sm:grid-cols-2">
        {firstAccessOptions.map((option) => (
          <label
            key={option.value}
            className={cn("flex cursor-pointer gap-3 rounded-xl border p-3 text-sm transition", value === option.value ? "border-[#1D4E35] bg-[#f8fbf8]" : "border-gray-200 hover:border-gray-300")}
          >
            <input className="mt-0.5 accent-[#1D4E35]" type="radio" name="first-access" checked={value === option.value} onChange={() => onChange(option.value)} />
            <span>
              <span className="block font-medium text-gray-800">{option.title}</span>
              <span className="block text-xs text-gray-500">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function missingField(form: UserForm, firstAccess: FirstAccess): string | null {
  if (!form.username.trim()) return "Inserisci lo username.";
  if (!form.email.trim()) return "Inserisci l'email.";
  const needsPassword = firstAccess === "password" && (!form.password || isPasswordTooShort(form.password));
  return needsPassword ? "Inserisci una password di almeno 8 caratteri." : null;
}

async function createUser(token: string, form: UserForm, firstAccess: FirstAccess): Promise<{ user: ApplicationUser; inviteError: string | null }> {
  const payload = formPayload({ ...form, password: firstAccess === "password" ? form.password : "" });
  const user = await createApplicationUser(token, { ...payload, username: form.username.trim() });
  if (firstAccess === "password") return { user, inviteError: null };
  try {
    await sendApplicationUserInvite(token, user.id);
    return { user, inviteError: null };
  } catch (error) {
    return { user, inviteError: errorMessage(error, "invio non riuscito") };
  }
}

type CreateDrawerProps = {
  currentUser: CurrentUser | null;
  modules: ModuleOption[];
  reload: (token: string) => Promise<void>;
  notify: Notify;
  onCreated: (userId: number) => void;
  onClose: () => void;
};

export function UserCreateDrawer({ currentUser, modules, reload, notify, onCreated, onClose }: CreateDrawerProps) {
  const [form, setForm] = useState(emptyForm);
  const [firstAccess, setFirstAccess] = useState<FirstAccess>("invite");
  const { busy, run } = useSessionAction(notify);
  const missing = missingField(form, firstAccess);
  const update = (changes: Partial<UserForm>) => setForm((current) => ({ ...current, ...changes }));

  const submit = () => run(async (token) => {
    const { user, inviteError } = await createUser(token, form, firstAccess);
    await reload(token);
    onCreated(user.id);
    if (inviteError) throw new Error(`Utente ${user.username} creato, ma l'email di attivazione non è partita: ${inviteError}. Puoi inviarla di nuovo da questa scheda.`);
    return firstAccess === "invite"
      ? `Utente ${user.username} creato: email di attivazione inviata.`
      : `Utente ${user.username} creato.`;
  }, "Creazione utente non riuscita");

  return (
    <UserDrawer
      label="Nuovo utente"
      heading={<><h2 className="text-lg font-semibold text-gray-900">Nuovo utente</h2><p className="text-sm text-gray-500">Dati, ruolo e moduli. I permessi di dettaglio si regolano subito dopo.</p></>}
      dirty={!isSameForm(form, emptyForm())}
      onClose={onClose}
      footer={(
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-500">{missing}</p>
          <button className="btn-primary" disabled={busy || missing !== null} type="button" onClick={() => void submit()}>
            {busy ? "Creazione..." : "Crea utente"}
          </button>
        </div>
      )}
    >
      <div className="grid gap-4 lg:grid-cols-12">
        <TextField label="Username" value={form.username} placeholder="nome.cognome" autoComplete="off" onChange={(username) => update({ username })} />
        <TextField label="Email" type="email" value={form.email} placeholder="utente@ente.local" autoComplete="off" onChange={(email) => update({ email })} />
        <FirstAccessField value={firstAccess} onChange={setFirstAccess} />
        <GaiaRoleField value={form.role} options={assignableRoles(currentUser)} canAssignSuperAdmin={currentUser?.role === "super_admin"} onChange={(role) => update({ role })} />
        {firstAccess === "password"
          ? <PasswordField label="Password" value={form.password} placeholder="Minimo 8 caratteri" onChange={(password) => update({ password })} />
          : null}
      </div>
      <h3 className="mb-2 mt-6 text-sm font-medium text-gray-700">Moduli</h3>
      <div className="divide-y divide-gray-100 rounded-xl border border-gray-100">
        {modules.map((option) => (
          <ModuleRow
            key={option.moduleKey}
            option={option}
            enabled={form.modules[option.moduleKey]}
            onToggle={(enabled) => update({ modules: { ...form.modules, [option.moduleKey]: enabled } })}
          />
        ))}
      </div>
    </UserDrawer>
  );
}
