import type { DragEvent, ReactNode } from "react";
import type { UserDropMode } from "@/features/organigramma/organigramma-workspace";
import { cn } from "@/lib/cn";
import type { OrgUnitTreeNode } from "@/types/api";

type TreeNodeDropProps = {
  node: OrgUnitTreeNode;
  draggingNodeId: string | null;
  draggingUserId: number | null;
  canManage: boolean;
  canAssignPeople: boolean;
  userDropMode: UserDropMode;
  onMove: (nodeId: string, parentId: string | null) => void;
  onAssignUser: (userId: number, unitId: string, mode: UserDropMode) => void;
};

type TreeNodeRowProps = TreeNodeDropProps & {
  depth: number;
  hasChildren: boolean;
  isOpen: boolean;
  isSelected: boolean;
  isHit: boolean;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  onDragStart: (id: string | null) => void;
  onDragEnd: () => void;
  children: ReactNode;
};

export function createTreeNodeDropActions({
  node,
  draggingNodeId,
  draggingUserId,
  canManage,
  canAssignPeople,
  userDropMode,
  onMove,
  onAssignUser,
}: TreeNodeDropProps) {
  const canMoveHere = canManage && !!draggingNodeId && draggingNodeId !== node.id;
  const canAssignHere = canAssignPeople && draggingUserId != null;

  return {
    canMoveHere,
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      if (canMoveHere || canAssignHere) {
        event.preventDefault();
      }
    },
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      if (canAssignHere) {
        event.preventDefault();
        onAssignUser(draggingUserId, node.id, userDropMode);
        return;
      }
      if (!canMoveHere) return;
      event.preventDefault();
      onMove(draggingNodeId, node.id);
    },
  };
}

export function TreeNodeRow({
  node,
  depth,
  hasChildren,
  isOpen,
  isSelected,
  isHit,
  draggingNodeId,
  draggingUserId,
  canManage,
  canAssignPeople,
  userDropMode,
  onToggle,
  onSelect,
  onDragStart,
  onDragEnd,
  onMove,
  onAssignUser,
  children,
}: TreeNodeRowProps) {
  const drop = createTreeNodeDropActions({
    node,
    draggingNodeId,
    draggingUserId,
    canManage,
    canAssignPeople,
    userDropMode,
    onMove,
    onAssignUser,
  });

  return (
    <div
      role="treeitem"
      data-testid={`tree-node-${node.id}`}
      aria-expanded={hasChildren ? isOpen : undefined}
      aria-selected={isSelected}
      tabIndex={0}
      draggable={canManage}
      onClick={() => onSelect(node.id)}
      onDragStart={() => onDragStart(node.id)}
      onDragEnd={onDragEnd}
      onDragOver={drop.onDragOver}
      onDrop={drop.onDrop}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(node.id);
        } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && hasChildren) {
          onToggle(node.id);
        }
      }}
      className={cn(
        "group flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#1D9E75]/60",
        isSelected
          ? "border-[#1D4E35] bg-[#D3EAD4]"
          : isHit
            ? "border-[#bfe5d6] bg-[#f1faf4] hover:bg-[#e9f6ee]"
            : "border-transparent hover:border-[#e6ebe5] hover:bg-[#f5f9f4]",
        drop.canMoveHere ? "hover:border-[#1D9E75]" : "",
        draggingNodeId === node.id ? "opacity-60" : "",
      )}
      style={{ marginLeft: depth * 16 }}
    >
      {children}
    </div>
  );
}
