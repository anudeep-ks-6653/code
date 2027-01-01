"use client";

import { useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { reorderChildren } from "@/actions/people";
import type { ChartPerson } from "@/lib/tree";

function Item({ id, label }: { id: string; label: string }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  return (
    <li
      ref={setNodeRef}
      className="sortable-item"
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 }}
    >
      <button
        type="button"
        className="drag-handle"
        ref={setActivatorNodeRef}
        aria-label={`Drag to reorder ${label}`}
        {...attributes}
        {...listeners}
      >
        ⠿
      </button>
      {label}
    </li>
  );
}

/** Drag-to-reorder list of one parent's children. Each drop is saved straight away. */
export default function SiblingOrder({
  parent,
  byId,
  onDone,
}: {
  parent: ChartPerson;
  byId: Map<string, ChartPerson>;
  onDone: () => void;
}) {
  const [order, setOrder] = useState(parent.rels.children);
  const [status, setStatus] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const previous = order;
    const next = arrayMove(order, order.indexOf(String(e.active.id)), order.indexOf(String(e.over.id)));
    setOrder(next);
    setSaving(true);
    const res = await reorderChildren({ parentId: parent.id, childIds: next });
    setSaving(false);
    if (res.ok) setStatus({ kind: "success", text: "Order saved." });
    else {
      setOrder(previous);
      setStatus({ kind: "error", text: res.error });
    }
  }

  return (
    <div>
      <h3>Order of {parent.data.name}&apos;s children</h3>
      <p className="muted">Drag the handle to change the order. The tree shows them left to right.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ul className="sortable-list">
            {order.map((id) => (
              <Item key={id} id={id} label={byId.get(id)?.data.name ?? "Unknown"} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {saving && <p className="muted">Saving…</p>}
      {status && <p className={status.kind}>{status.text}</p>}
      <button onClick={onDone}>Done</button>
    </div>
  );
}
