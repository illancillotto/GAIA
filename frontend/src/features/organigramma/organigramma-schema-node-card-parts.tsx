import type { ReactNode } from "react";
import { UsersIcon } from "@/components/ui/icons";
import { Pill } from "@/features/organigramma/organigramma-pill";
import type { SchemaNodeMeta, UserDropMode } from "@/features/organigramma/organigramma-workspace";
import { cn } from "@/lib/cn";
import type { OrgUnitTreeNode } from "@/types/api";

type SchemaNodeCardDropProps = {
  node: OrgUnitTreeNode;
  onSelect: (id: string, event?: React.MouseEvent) => void;
  draggingUserId: number | null;
  userDropMode: UserDropMode;
  linkDraft: { sourceId: string; mode: "above" | "below" } | null;
  onCardPointerDown: (nodeId: string, event: React.PointerEvent<HTMLDivElement>) => void;
  onCardContextMenu: (nodeId: string, event: React.MouseEvent<HTMLDivElement>) => void;
  onConnectNode: (targetId: string) => void;
  onAssignUser: (userId: number, unitId: string, mode: UserDropMode) => void;
  canManage: boolean;
};

type SchemaNodeCardSurfaceProps = SchemaNodeCardDropProps & {
  selectedId: string | null;
  isMultiSelected: boolean;
  collapsed: boolean;
  draggingNodeId: string | null;
  animated: boolean;
  children: ReactNode;
};

export function createSchemaNodeCardActions({
  node,
  onSelect,
  draggingUserId,
  userDropMode,
  linkDraft,
  onCardPointerDown,
  onCardContextMenu,
  onConnectNode,
  onAssignUser,
  canManage,
}: SchemaNodeCardDropProps) {
  const isLinkTarget = linkDraft?.sourceId !== node.id;
  const connectsHere = linkDraft != null && isLinkTarget;
  const canAssignHere = draggingUserId != null;

  return {
    isLinkTarget,
    connectsHere,
    onDragOver: (event: React.DragEvent<HTMLDivElement>) => {
      if (canAssignHere) event.preventDefault();
    },
    onDrop: (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      if (canAssignHere) {
        void onAssignUser(draggingUserId, node.id, userDropMode);
      }
    },
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
      if (connectsHere) {
        event.preventDefault();
        void onConnectNode(node.id);
        return;
      }
      if (canManage) {
        onCardPointerDown(node.id, event);
      }
    },
    onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => {
      if (!canManage) return;
      onCardContextMenu(node.id, event);
    },
    onClick: (event: React.MouseEvent<HTMLDivElement>) => {
      if (!linkDraft) onSelect(node.id, event);
    },
  };
}

export function SchemaNodeCardSurface(props: SchemaNodeCardSurfaceProps) {
  const {
    node,
    selectedId,
    isMultiSelected,
    collapsed,
    linkDraft,
    draggingNodeId,
    canManage,
    animated,
    children,
  } = props;
  const isSelected = selectedId === node.id;
  const actions = createSchemaNodeCardActions(props);

  return (
    <div
      data-schema-node-card=""
      data-testid={`schema-node-${node.id}`}
      onDragOver={actions.onDragOver}
      onDrop={actions.onDrop}
      className={cn(
        "relative w-[246px] select-none rounded-[24px] border p-4 shadow-[0_18px_50px_rgba(15,23,42,0.08)] transition-all",
        node.tipo === "direzione"
          ? "border-[#7ea1bf] bg-[linear-gradient(180deg,#fdfefe,#edf4fa)]"
          : node.tipo === "settore"
            ? "border-[#efb295] bg-[linear-gradient(180deg,#fffdfc,#fff2eb)]"
            : "border-[#a9c6b1] bg-[linear-gradient(180deg,#fefefe,#edf8ef)]",
        isSelected ? "ring-2 ring-[#1D4E35]/40" : "",
        isMultiSelected ? "ring-2 ring-[#1D9E75]/60" : "",
        collapsed ? "border-dashed shadow-[0_6px_0_-2px_rgba(125,145,135,0.35),0_12px_0_-6px_rgba(125,145,135,0.2),0_18px_50px_rgba(15,23,42,0.08)]" : "",
        actions.connectsHere ? "hover:border-[#b45309]" : "",
        linkDraft && !actions.isLinkTarget ? "ring-2 ring-[#b45309]/60" : "",
        canManage ? "cursor-grab touch-none" : "",
        draggingNodeId === node.id ? "cursor-grabbing" : "",
        animated ? "duration-300 ease-out" : "",
      )}
      onPointerDown={actions.onPointerDown}
      onContextMenu={actions.onContextMenu}
      onClick={actions.onClick}
    >
      <div className="relative">
        {children}
      </div>
    </div>
  );
}

function SchemaNodeLinkButton({
  node,
  mode,
  title,
  onBeginLink,
  children,
}: {
  node: OrgUnitTreeNode;
  mode: "above" | "below";
  title: string;
  onBeginLink: (nodeId: string, mode: "above" | "below") => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onBeginLink(node.id, mode);
      }}
      className="rounded-full border border-[#d6dfef] bg-white px-2 py-1 text-[11px] font-semibold text-[#2f5da8] hover:bg-[#eef3fb]"
      title={title}
    >
      {children}
    </button>
  );
}

export function SchemaNodeCardActions({
  node,
  onDetachParent,
  onBeginLink,
}: {
  node: OrgUnitTreeNode;
  onDetachParent: (nodeId: string) => void;
  onBeginLink: (nodeId: string, mode: "above" | "below") => void;
}) {
  return (
    <div className="ml-auto flex items-center gap-1">
      {node.parent_id ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onDetachParent(node.id);
          }}
          className="rounded-full border border-[#e6d3d3] bg-white px-2 py-1 text-[11px] font-semibold text-[#9a3b3b] hover:bg-[#fdf2f2]"
          title="Scollega questo blocco dal padre"
        >
          Scollega
        </button>
      ) : null}
      <SchemaNodeLinkButton
        node={node}
        mode="below"
        title="Scegli il padre: questo blocco verrà spostato sotto la card che clicchi"
        onBeginLink={onBeginLink}
      >
        ↑
      </SchemaNodeLinkButton>
      <SchemaNodeLinkButton
        node={node}
        mode="above"
        title="Aggancia figli: i blocchi che clicchi finiranno sotto questa card (anche più di uno)"
        onBeginLink={onBeginLink}
      >
        ↓
      </SchemaNodeLinkButton>
    </div>
  );
}

export function SchemaCollapseToggleButton({
  node,
  onToggleCollapse,
  className,
  title,
  children,
}: {
  node: OrgUnitTreeNode;
  onToggleCollapse: (id: string) => void;
  className: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onToggleCollapse(node.id);
      }}
      onPointerDown={(event) => event.stopPropagation()}
      className={className}
      title={title}
    >
      {children}
    </button>
  );
}

export function SchemaNodeCardBody({
  node,
  nodeMeta,
  subtreeSize,
  collapsed,
  onToggleCollapse,
  onOpenPerson,
}: {
  node: OrgUnitTreeNode;
  nodeMeta: SchemaNodeMeta | undefined;
  subtreeSize: number;
  collapsed: boolean;
  onToggleCollapse: (id: string) => void;
  onOpenPerson: (id: number) => void;
}) {
  const lead = nodeMeta?.lead ?? null;

  return (
    <>
      <div className="text-center font-serif text-[18px] font-semibold leading-tight text-[#051b12]">{node.nome}</div>
      <div className="mt-2 text-center text-[12.5px] text-[#3a4a3f]">
        {lead?.title ?? "Unità senza responsabile esplicito"}
      </div>
      <div className="mt-1 text-center text-[12px] text-[#5f6d61]">
        {lead?.person?.full_name ?? lead?.person?.username ?? "Nessun responsabile diretto"}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <Pill className="border-[#d5e2d8] bg-white text-[#1D4E35]">
          <UsersIcon className="h-3 w-3" /> {nodeMeta?.totalPeople ?? node.person_count}
        </Pill>
        <Pill className="border-[#e6ebe5] bg-white text-[#5f6d61]">
          diretti {nodeMeta?.directPeople ?? node.person_count}
        </Pill>
      </div>
      {subtreeSize > 0 ? (
        <div className="mt-2 flex justify-center">
          <SchemaCollapseToggleButton
            node={node}
            onToggleCollapse={onToggleCollapse}
            className={cn(
              "rounded-full border px-3 py-1 text-[11.5px] font-semibold",
              collapsed
                ? "border-[#e7c89a] bg-[#fdf3e3] text-[#7c3d06] hover:bg-[#fbe9cf]"
                : "border-[#d6dfef] bg-white text-[#2f5da8] hover:bg-[#eef3fb]",
            )}
            title={collapsed ? "Mostra di nuovo il sotto-albero raggruppato" : "Nascondi il sotto-albero in questo blocco"}
          >
            {collapsed ? `Esplodi (+${subtreeSize})` : "Raggruppa"}
          </SchemaCollapseToggleButton>
        </div>
      ) : null}
      {lead?.person ? (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOpenPerson(lead.user_id);
            }}
            className="rounded-full border border-[#d5e2d8] bg-white px-3 py-1 text-[11.5px] font-medium text-[#1D4E35] hover:bg-[#edf5f0]"
          >
            Apri scheda responsabile
          </button>
        </div>
      ) : null}
    </>
  );
}
