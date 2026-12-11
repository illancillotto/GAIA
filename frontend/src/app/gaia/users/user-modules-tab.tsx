import { useState, type ReactNode } from "react";

import { filterEditableSections, type SectionOverrideValue } from "./section-permissions";
import type { ModuleOption } from "./user-model";
import type { UserEditor } from "./use-user-editor";
import { Badge } from "@/components/ui/badge";
import { ChevronRightIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import type { SectionResponse } from "@/types/api";

export function ModuleRow({ option, enabled, onToggle, children }: {
  option: ModuleOption; enabled: boolean; onToggle: (enabled: boolean) => void; children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
        <input
          className="h-4 w-4 accent-[#1D4E35]"
          type="checkbox"
          aria-label={option.label}
          checked={enabled}
          onChange={(event) => onToggle(event.target.checked)}
        />
        <span className="min-w-0">
          <span className={cn("block text-sm font-medium", enabled ? "text-gray-900" : "text-gray-500")}>{option.label}</span>
          <span className="block truncate text-xs text-gray-400">{option.description}</span>
        </span>
      </label>
      {children}
    </div>
  );
}

function SectionRow({ section, editor, disabled }: { section: SectionResponse; editor: UserEditor; disabled: boolean }) {
  const value = editor.draft[section.id] ?? "inherit";
  const granted = editor.permissions?.resolved.find((item) => item.section_key === section.key)?.is_granted;
  return (
    <label className="flex items-center justify-between gap-4 py-2.5">
      <span className="min-w-0">
        <span className="block text-sm text-gray-800">{section.label}</span>
        <span className="block text-xs text-gray-500">{section.description || section.key}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {editor.permissions ? <Badge variant={granted ? "success" : "neutral"}>{granted ? "Oggi consentito" : "Oggi negato"}</Badge> : null}
        <select
          aria-label={`Permesso ${section.label}`}
          className={cn("form-control w-36 disabled:bg-gray-50 disabled:text-gray-400", value !== "inherit" && "border-amber-300 bg-amber-50")}
          value={value}
          disabled={disabled}
          onChange={(event) => editor.setSection(section.id, event.target.value as SectionOverrideValue)}
        >
          <option value="inherit">Come da ruolo</option>
          <option value="grant">Consenti</option>
          <option value="deny">Nega</option>
        </select>
      </span>
    </label>
  );
}

function ModulePermissions({ sections, enabled, editor }: { sections: SectionResponse[]; enabled: boolean; editor: UserEditor }) {
  return (
    <div className="border-t border-gray-100 bg-gray-50/60 px-4 py-2">
      {!enabled ? <p className="py-2 text-xs text-gray-500">Abilita il modulo per rendere effettivi questi permessi.</p> : null}
      <div className="divide-y divide-gray-100">
        {sections.map((section) => (
          <SectionRow key={section.id} section={section} editor={editor} disabled={!enabled || !editor.canEditPermissions || editor.permissionsLoading || editor.busy} />
        ))}
      </div>
    </div>
  );
}

function moduleSections(moduleKey: string, sections: SectionResponse[]): SectionResponse[] {
  const keys = moduleKey === "presenze" ? ["presenze", "organigramma"] : [moduleKey];
  return keys.flatMap((key) => sections.filter((section) => section.module === key));
}

function customCount(sections: SectionResponse[], editor: UserEditor): number {
  return sections.filter((section) => (editor.draft[section.id] ?? "inherit") !== "inherit").length;
}

function ModuleItem({ option, catalog, visible, forceOpen, editor }: {
  option: ModuleOption; catalog: SectionResponse[]; visible: SectionResponse[]; forceOpen: boolean; editor: UserEditor;
}) {
  const [toggled, setToggled] = useState(false);
  const enabled = editor.form.modules[option.moduleKey];
  const all = moduleSections(option.moduleKey, catalog);
  const shown = moduleSections(option.moduleKey, visible);
  const open = forceOpen || toggled;
  const custom = customCount(all, editor);
  if (forceOpen && shown.length === 0) return null;
  return (
    <div>
      <ModuleRow option={option} enabled={enabled} onToggle={(value) => editor.setModule(option.moduleKey, value)}>
        {custom > 0 ? <Badge variant="warning">{custom === 1 ? "1 personalizzato" : `${custom} personalizzati`}</Badge> : null}
        {all.length > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`Permessi ${option.label}`}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#1D4E35] hover:bg-[#EAF3E8]"
            onClick={() => setToggled(!toggled)}
          >
            Permessi ({all.length})
            <ChevronRightIcon className={cn("h-3.5 w-3.5 transition", open && "rotate-90")} />
          </button>
        ) : null}
      </ModuleRow>
      {open ? <ModulePermissions sections={shown} enabled={enabled} editor={editor} /> : null}
    </div>
  );
}

function permissionsHint(editor: UserEditor): string {
  if (editor.permissionsLoading) return "Caricamento permessi...";
  if (editor.permissionsError) return "Permessi attuali non disponibili.";
  return editor.canEditPermissions
    ? "Spunta i moduli da abilitare. Apri «Permessi» solo se serve un'eccezione rispetto al ruolo."
    : "Puoi abilitare i moduli. I permessi di dettaglio di questo utente sono in sola lettura.";
}

export function UserModulesTab({ editor, modules, sections }: { editor: UserEditor; modules: ModuleOption[]; sections: SectionResponse[] }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [overrideOnly, setOverrideOnly] = useState(false);
  const visible = filterEditableSections({ sections, draft: editor.draft, searchTerm, overrideOnly });
  const filtering = searchTerm.trim() !== "" || overrideOnly;
  const nothingFound = filtering && modules.every(({ moduleKey }) => moduleSections(moduleKey, visible).length === 0);
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">{permissionsHint(editor)}</p>
      <div className="flex flex-wrap items-center gap-3">
        <input
          aria-label="Cerca un permesso"
          className="form-control min-w-52 flex-1"
          type="search"
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          placeholder="Cerca un permesso"
        />
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input className="accent-[#1D4E35]" type="checkbox" checked={overrideOnly} onChange={(event) => setOverrideOnly(event.target.checked)} />
          Solo personalizzati
        </label>
      </div>
      {nothingFound ? <p className="rounded-xl border border-dashed border-gray-200 p-4 text-sm text-gray-500">Nessun permesso trovato.</p> : null}
      <div className={cn("divide-y divide-gray-100 rounded-xl border border-gray-100", nothingFound && "hidden")}>
        {modules.map((option) => (
          <ModuleItem key={option.moduleKey} option={option} catalog={sections} visible={visible} forceOpen={filtering} editor={editor} />
        ))}
      </div>
    </div>
  );
}
