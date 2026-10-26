import { flexRender, type Header, type HeaderGroup } from "@tanstack/react-table";

type DataTableHeadProps<TData> = {
  headerGroups: HeaderGroup<TData>[];
  disableSorting: boolean;
};

type HeaderSortButtonProps<TData> = {
  header: Header<TData, unknown>;
  disableSorting: boolean;
};

function HeaderSortButton<TData>({ header, disableSorting }: HeaderSortButtonProps<TData>) {
  const sortable = !disableSorting && header.column.getCanSort();

  return (
    <button
      type="button"
      onClick={disableSorting ? undefined : header.column.getToggleSortingHandler()}
      className={sortable ? "flex items-center gap-2 text-left" : "text-left"}
    >
      <span>{flexRender(header.column.columnDef.header, header.getContext())}</span>
      {sortable ? (
        <span className="text-xs text-gray-400">
          {header.column.getIsSorted() === "asc"
            ? "↑"
            : header.column.getIsSorted() === "desc"
            ? "↓"
            : "↕"}
        </span>
      ) : null}
    </button>
  );
}

export function DataTableHead<TData>({ headerGroups, disableSorting }: DataTableHeadProps<TData>) {
  return (
    <thead>
      {headerGroups.map((headerGroup) => (
        <tr key={headerGroup.id}>
          {headerGroup.headers.map((header) => (
            <th key={header.id}>
              {header.isPlaceholder ? null : <HeaderSortButton header={header} disableSorting={disableSorting} />}
            </th>
          ))}
        </tr>
      ))}
    </thead>
  );
}
