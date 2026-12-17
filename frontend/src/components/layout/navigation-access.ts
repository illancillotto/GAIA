import type { NavigationItem, NavigationSection } from "./navigation";

export type NavigationAccess = { role?: string; grantedSectionKeys: string[] };

export const ADMIN_ROLES = ["admin", "super_admin"];
export const HR_ROLES = ["hr_manager", ...ADMIN_ROLES];

function canOpen({ roles, section }: NavigationItem, { role = "", grantedSectionKeys }: NavigationAccess): boolean {
  return (!roles || roles.includes(role)) && (!section || grantedSectionKeys.includes(section));
}

function getVisibleItem(item: NavigationItem, access: NavigationAccess): NavigationItem[] {
  if (!item.subItems) return canOpen(item, access) ? [item] : [];
  const subItems = item.subItems.filter((subItem) => canOpen(subItem, access));
  return subItems.length > 0 ? [{ ...item, href: subItems[0].href, subItems }] : [];
}

/** Toglie dal menu le pagine che l'utente non può aprire, e i gruppi e le sezioni rimasti vuoti. */
export function getVisibleSections(sections: NavigationSection[], access: NavigationAccess): NavigationSection[] {
  return sections
    .map((section) => ({ ...section, items: section.items.flatMap((item) => getVisibleItem(item, access)) }))
    .filter((section) => section.items.length > 0);
}
