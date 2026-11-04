"use client";

import { useEffect, useRef, useState } from "react";

type Controls = {
  index: number;
  count: number;
  dragging: boolean;
  /** Spread onto the drag handle (works with touch, mouse and pen). */
  handleProps: {
    onPointerDown: (e: React.PointerEvent) => void;
    style: React.CSSProperties;
    "aria-label": string;
    type: "button";
  };
  moveUp: () => void;
  moveDown: () => void;
};

/**
 * Pointer-based drag-to-reorder with up/down buttons as the accessible fallback.
 * Calls onCommit with the new id order when a drag or move finishes.
 */
export function SortableList<T extends { id: string }>({
  items,
  onCommit,
  render,
  disabled,
  className,
}: {
  items: T[];
  onCommit: (ids: string[]) => void;
  render: (item: T, c: Controls) => React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const [order, setOrder] = useState(items);
  const [dragId, setDragId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const orderRef = useRef(order);
  orderRef.current = order;

  useEffect(() => setOrder(items), [items]);

  const commit = (next: T[]) => {
    const before = items.map((i) => i.id).join();
    const after = next.map((i) => i.id).join();
    if (before !== after) onCommit(next.map((i) => i.id));
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it!);
    setOrder(next);
    commit(next);
  };

  const startDrag = (id: string) => (e: React.PointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    setDragId(id);
    const onMove = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-sort-id]");
      if (!el || !listRef.current?.contains(el)) return;
      const overId = el.dataset.sortId!;
      if (overId === id) return;
      setOrder((cur) => {
        const from = cur.findIndex((x) => x.id === id);
        const to = cur.findIndex((x) => x.id === overId);
        if (from < 0 || to < 0) return cur;
        const next = [...cur];
        const [it] = next.splice(from, 1);
        next.splice(to, 0, it!);
        return next;
      });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setDragId(null);
      commit(orderRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <ul ref={listRef} className={className}>
      {order.map((item, index) => (
        <li key={item.id} data-sort-id={item.id} className={dragId === item.id ? "relative z-10 opacity-80" : undefined}>
          {render(item, {
            index,
            count: order.length,
            dragging: dragId === item.id,
            handleProps: {
              type: "button",
              onPointerDown: startDrag(item.id),
              style: { touchAction: "none", cursor: disabled ? "not-allowed" : "grab" },
              "aria-label": "Drag to reorder",
            },
            moveUp: () => move(index, index - 1),
            moveDown: () => move(index, index + 1),
          })}
        </li>
      ))}
    </ul>
  );
}
