import { useRef, useState } from "react";

export function useDragScroll() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragState = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });
  const [isDragging, setIsDragging] = useState(false);

  function handleDragStart(event: React.MouseEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select")) return;
    const el = event.currentTarget;
    dragState.current = { active: true, startX: event.pageX, scrollLeft: el.scrollLeft, moved: false };
    setIsDragging(true);
  }

  function handleDragMove(event: React.MouseEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!el || !dragState.current.active) return;
    const delta = event.pageX - dragState.current.startX;
    if (Math.abs(delta) > 3) dragState.current.moved = true;
    el.scrollLeft = dragState.current.scrollLeft - delta;
  }

  function handleDragEnd() {
    if (!dragState.current.active) return;
    dragState.current.active = false;
    setIsDragging(false);
  }

  function handleClickCapture(event: React.MouseEvent<HTMLDivElement>) {
    if (dragState.current.moved) {
      event.preventDefault();
      event.stopPropagation();
      dragState.current.moved = false;
    }
  }

  return {
    scrollRef,
    isDragging,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    handleClickCapture,
  };
}
