"use client";

import { useCallback, useState, type ReactNode } from "react";

import type { ScarichiNotice } from "@/types/ruolo-scarichi";
import { CheckFilter, checksOf, sharedCodes } from "./notice-checks";
import { NoticePreview } from "./notice-preview";
import { Table } from "./shared";

type Props = { token: string; canApprove?: boolean; items: ScarichiNotice[]; checks?: boolean; head: string[]; row: (notice: ScarichiNotice, shared: Set<string>, onPreview: () => void) => ReactNode };

/** Notices with the filter on what to check and the preview: same behaviour in the practices and in the guided procedure. */
export function ReviewedList({ token, canApprove, items, checks = true, head, row }: Props) {
  const [filter, setFilter] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const close = useCallback(() => setOpened(null), []);
  const kept = items.filter((notice) => checksOf(notice).some((check) => check.code === filter));
  // A refresh may solve the last case of a filter: the whole list comes back.
  const shown = kept.length > 0 ? kept : items;
  const shared = sharedCodes(items);
  return <>
    {checks && <CheckFilter notices={items} value={kept.length > 0 ? filter : null} onChange={setFilter} />}
    <Table head={head}>{shown.map((notice) => row(notice, shared, () => setOpened(notice.id)))}</Table>
    {opened && shown.some((notice) => notice.id === opened) && <NoticePreview token={token} canApprove={canApprove} notices={shown} id={opened} onSelect={setOpened} onClose={close} />}
  </>;
}
