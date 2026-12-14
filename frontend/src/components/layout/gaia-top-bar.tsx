"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { canManageGaiaUsers } from "@/components/layout/navigation";
import {
  getVisiblePlatformModuleGroups,
  isPlatformModuleActive,
  type PlatformModuleEntry,
  type PlatformModuleGroup,
} from "@/components/layout/platform-module-groups";
import { Avatar } from "@/components/ui/avatar";
import { ChevronDownIcon, LogOutIcon, MenuIcon, UserIcon, UsersIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import type { CurrentUser } from "@/types/api";

type GaiaTopBarProps = {
  currentUser: CurrentUser;
  pathname: string;
  onLogout: () => void;
  search?: ReactNode;
  onOpenNavigation?: () => void;
};

type OpenGroup = { key: string; left: number };

const PANEL_WIDTH = 320;
const GROUP_PANEL_ID = "gaia-module-group-panel";
const USER_MENU_ID = "gaia-user-menu";
const TRIGGER_CLASS =
  "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold text-gray-600 transition-colors hover:bg-[#f0f3ee] hover:text-gray-900 md:min-h-9";
const ACTIVE_TRIGGER_CLASS = "bg-[#EAF3E8] text-[#1D4E35] hover:bg-[#E3EFE1] hover:text-[#1D4E35]";
const PANEL_CLASS =
  "absolute top-full z-50 mt-1 rounded-xl border border-gray-200 bg-white p-1.5 shadow-[0_14px_36px_rgba(15,35,25,0.16)]";

function useDismiss(isOpen: boolean, containerRef: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, containerRef, close]);
}

function activeModuleOf(group: PlatformModuleGroup, pathname: string): PlatformModuleEntry | undefined {
  return group.modules.find((module) => isPlatformModuleActive(module, pathname));
}

function SingleModuleLink({ module, pathname }: { module: PlatformModuleEntry; pathname: string }) {
  const isActive = isPlatformModuleActive(module, pathname);
  const Icon = module.icon;
  return (
    <Link
      href={module.href}
      aria-current={isActive ? "location" : undefined}
      data-active={isActive}
      className={cn(TRIGGER_CLASS, isActive && ACTIVE_TRIGGER_CLASS)}
    >
      <Icon className="h-4 w-4" />
      {module.label}
    </Link>
  );
}

function GroupTrigger({
  group,
  pathname,
  isOpen,
  onToggle,
}: {
  group: PlatformModuleGroup;
  pathname: string;
  isOpen: boolean;
  onToggle: (key: string, button: HTMLElement) => void;
}) {
  if (group.modules.length === 1) return <SingleModuleLink module={group.modules[0]} pathname={pathname} />;
  const activeModule = activeModuleOf(group, pathname);
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-controls={isOpen ? GROUP_PANEL_ID : undefined}
      data-active={Boolean(activeModule)}
      onClick={(event) => onToggle(group.key, event.currentTarget)}
      className={cn(TRIGGER_CLASS, activeModule && ACTIVE_TRIGGER_CLASS, isOpen && "bg-[#f0f3ee]")}
    >
      {group.label}
      {activeModule ? <span className="font-medium text-[#2f6b4a]">· {activeModule.label}</span> : null}
      <ChevronDownIcon className={cn("h-3.5 w-3.5 transition-transform", isOpen && "rotate-180")} />
    </button>
  );
}

function GroupPanel({
  group,
  left,
  pathname,
  onNavigate,
}: {
  group: PlatformModuleGroup;
  left: number;
  pathname: string;
  onNavigate: () => void;
}) {
  return (
    <div id={GROUP_PANEL_ID} className={cn(PANEL_CLASS, "w-[min(20rem,calc(100vw-2rem))]")} style={{ left }}>
      <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-gray-500">{group.label}</p>
      <ul>
        {group.modules.map((module) => {
          const isActive = isPlatformModuleActive(module, pathname);
          const Icon = module.icon;
          return (
            <li key={module.href}>
              <Link
                href={module.href}
                aria-current={isActive ? "location" : undefined}
                onClick={onNavigate}
                className={cn(
                  "flex min-h-11 items-start gap-2.5 rounded-lg px-2.5 py-2 text-sm text-gray-700 transition-colors hover:bg-[#f0f3ee]",
                  isActive && "bg-[#EAF3E8] text-[#1D4E35]",
                )}
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="block font-semibold">{module.label}</span>
                  <span className="block text-xs text-gray-500">{module.description}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ModuleGroupsNav({ groups, pathname }: { groups: PlatformModuleGroup[]; pathname: string }) {
  const [openGroup, setOpenGroup] = useState<OpenGroup | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const close = useCallback(() => setOpenGroup(null), []);
  useDismiss(openGroup !== null, rootRef, close);

  useEffect(function centerActiveGroup() {
    close();
    const nav = navRef.current!;
    const active = nav.querySelector<HTMLElement>('[data-active="true"]');
    if (active) nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [pathname, close]);

  function toggle(key: string, button: HTMLElement) {
    if (openGroup?.key === key) return close();
    const root = rootRef.current!.getBoundingClientRect();
    const left = Math.min(button.getBoundingClientRect().left - root.left, Math.max(0, root.width - PANEL_WIDTH));
    setOpenGroup({ key, left: Math.max(0, left) });
  }

  const shownGroup = groups.find((group) => group.key === openGroup?.key);
  return (
    <div ref={rootRef} className="relative order-last min-w-0 basis-full border-t border-gray-100 md:order-none md:basis-auto md:border-0">
      <nav aria-label="Moduli GAIA" ref={navRef} className="flex items-center gap-1 overflow-x-auto overscroll-x-contain px-3 py-1 md:px-0">
        {groups.map((group) => (
          <GroupTrigger key={group.key} group={group} pathname={pathname} isOpen={openGroup?.key === group.key} onToggle={toggle} />
        ))}
      </nav>
      {shownGroup ? <GroupPanel group={shownGroup} left={openGroup!.left} pathname={pathname} onNavigate={close} /> : null}
    </div>
  );
}

function UserMenu({ currentUser, pathname, onLogout }: { currentUser: CurrentUser; pathname: string; onLogout: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setIsOpen(false), []);
  useDismiss(isOpen, rootRef, close);
  useEffect(() => close(), [pathname, close]);
  const itemClass = "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-gray-700 transition-colors hover:bg-[#f0f3ee]";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={`Menu utente ${currentUser.username}`}
        aria-expanded={isOpen}
        aria-controls={isOpen ? USER_MENU_ID : undefined}
        onClick={() => setIsOpen((value) => !value)}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-1.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-[#f0f3ee] md:min-h-9"
      >
        <Avatar label={currentUser.username} />
        <span className="hidden max-w-[12rem] truncate lg:block">{currentUser.username}</span>
        <ChevronDownIcon className="h-3.5 w-3.5" />
      </button>
      {isOpen ? (
        <div id={USER_MENU_ID} className={cn(PANEL_CLASS, "right-0 w-64")}>
          <div className="border-b border-gray-100 px-2.5 pb-2 pt-1.5">
            <p className="truncate text-sm font-semibold text-gray-900">{currentUser.username}</p>
            <p className="text-xs text-gray-500">{currentUser.role}</p>
          </div>
          <Link href="/me" onClick={close} aria-current={pathname.startsWith("/me") ? "location" : undefined} className={cn(itemClass, "mt-1")}>
            <UserIcon className="h-4 w-4" />
            La mia attività
          </Link>
          {canManageGaiaUsers(currentUser) ? (
            <Link href="/gaia/users" onClick={close} className={itemClass}>
              <UsersIcon className="h-4 w-4" />
              Utenti GAIA
            </Link>
          ) : null}
          <button type="button" onClick={() => { close(); onLogout(); }} className={itemClass}>
            <LogOutIcon className="h-4 w-4" />
            Esci
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Barra unica in alto: logo, moduli raggruppati, ricerca e menu utente. */
export function GaiaTopBar({ currentUser, pathname, onLogout, search, onOpenNavigation }: GaiaTopBarProps) {
  const groups = getVisiblePlatformModuleGroups(currentUser);
  return (
    <div className="flex flex-wrap items-center bg-white md:h-14 md:flex-nowrap md:gap-4 md:px-7">
      <div className="flex h-14 shrink-0 items-center gap-2 pl-4 md:pl-0">
        {onOpenNavigation ? (
          <button
            type="button"
            aria-label="Apri navigazione"
            onClick={onOpenNavigation}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-gray-100 text-gray-600 transition hover:bg-gray-50 hover:text-gray-900 md:hidden"
          >
            <MenuIcon className="h-4 w-4" />
          </button>
        ) : null}
        <Link href="/" aria-label="Home GAIA" className="inline-flex min-h-11 items-center font-headline text-xl font-bold italic text-[#1D4E35]">
          GAIA
        </Link>
      </div>
      <ModuleGroupsNav groups={groups} pathname={pathname} />
      <div className="ml-auto flex min-w-0 items-center justify-end gap-3 pr-4 md:flex-1 md:pr-0">
        {search}
        <UserMenu currentUser={currentUser} pathname={pathname} onLogout={onLogout} />
      </div>
    </div>
  );
}
