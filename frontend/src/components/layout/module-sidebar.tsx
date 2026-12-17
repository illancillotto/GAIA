"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";

import { isNavigationItemActive, NavItem } from "@/components/layout/nav-item";
import {
  type CurrentModuleKey, getModuleSections, type NavigationItem, type NavigationSection,
} from "@/components/layout/navigation";
import { ChevronRightIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

type ModuleSidebarProps = {
  currentModuleKey: CurrentModuleKey;
  reviewBadge?: number;
  userBadge?: number;
  grantedSectionKeys?: string[];
  currentUserRole?: string;
};

function NavGroup({ href, icon: Icon, label, subItems }: NavigationItem & { subItems: NavigationItem[] }) {
  const pathname = usePathname();
  const isOpen = subItems.some((subItem) => isNavigationItemActive(pathname, subItem));

  return (
    <div>
      <Link
        href={href}
        className={cn(
          "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-gray-50",
          isOpen ? "font-medium text-[#1D4E35]" : "text-gray-500 hover:text-gray-800",
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="flex-1">{label}</span>
      </Link>
      {isOpen ? (
        <div aria-label={label} className="ml-4 space-y-0.5 border-l border-gray-200 pl-1.5" role="group">
          {subItems.map((subItem) => <NavItem key={subItem.href} {...subItem} />)}
        </div>
      ) : null}
    </div>
  );
}

function NavEntry({ subItems, ...navItem }: NavigationItem) {
  return subItems ? <NavGroup {...navItem} subItems={subItems} /> : <NavItem {...navItem} />;
}

function CollapsibleSection({ label, items }: NavigationSection) {
  const pathname = usePathname();
  const contentId = useId();
  const [openChoice, setOpenChoice] = useState<boolean | null>(null);
  const isOpen = openChoice ?? items.some((navItem) => isNavigationItemActive(pathname, navItem));

  return (
    <div className="mt-3 border-t border-gray-100 pt-2">
      <button
        aria-controls={contentId}
        aria-expanded={isOpen}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-800"
        onClick={() => setOpenChoice(!isOpen)}
        type="button"
      >
        <span className="flex-1">{label}</span>
        <ChevronRightIcon className={cn("h-4 w-4 shrink-0 transition-transform", isOpen && "rotate-90")} />
      </button>
      <div className="space-y-0.5" hidden={!isOpen} id={contentId}>
        {items.map((navItem) => <NavEntry key={navItem.href} {...navItem} />)}
      </div>
    </div>
  );
}

function SidebarSection(section: NavigationSection) {
  if (section.collapsible) return <CollapsibleSection {...section} />;
  return (
    <>
      <p className="px-2 pb-1 pt-4 text-[10px] font-medium uppercase tracking-widest text-gray-600">{section.label}</p>
      {section.items.map((navItem) => <NavEntry key={navItem.href} {...navItem} />)}
    </>
  );
}

export function ModuleSidebar({
  currentModuleKey,
  reviewBadge = 0,
  userBadge = 0,
  grantedSectionKeys = [],
  currentUserRole,
}: ModuleSidebarProps) {
  const sections = getModuleSections({
    currentModuleKey,
    reviewBadge,
    userBadge,
    grantedSectionKeys,
    currentUserRole,
  });

  return (
    <div className="space-y-0.5 px-2 pb-3">
      {sections.map((section) => <SidebarSection key={section.label} {...section} />)}
    </div>
  );
}
