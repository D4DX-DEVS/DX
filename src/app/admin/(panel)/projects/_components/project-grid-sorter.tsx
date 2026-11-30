"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Star,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { reorderProjects } from "@/lib/actions/admin/projects";
import { cn } from "@/lib/utils";

export interface ProjectTile {
  id: string;
  title: string;
  subtitle: string;
  coverUrl: string | null;
  featured: boolean;
  draft: boolean;
}

type Move = "first" | "back" | "forward" | "last";

interface CardBodyProps {
  tile: ProjectTile;
  position: number;
}

/** The picture and words of a card, shared by the grid and the copy that follows the pointer. */
function CardBody({ tile, position }: CardBodyProps) {
  return (
    <>
      <span className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-raised-2">
        {tile.coverUrl ? (
          <Image src={tile.coverUrl} alt="" fill sizes="(min-width: 1280px) 22vw, (min-width: 640px) 45vw, 90vw" className="pointer-events-none object-cover" draggable={false} />
        ) : null}
        <span className="num absolute top-2 left-2 grid min-w-8 place-items-center rounded-lg bg-black/70 px-2 py-1 text-sm font-medium text-white">
          {position}
        </span>
        <span className="absolute top-2 right-2 flex gap-1">
          {tile.featured ? (
            <Badge className="gap-1 bg-brand text-on-brand">
              <Star className="size-3 fill-current" aria-hidden="true" />
              Home
            </Badge>
          ) : null}
          {tile.draft ? <Badge variant="secondary">Draft</Badge> : null}
        </span>
      </span>
      <span className={cn("block min-w-0 px-1 pt-2.5", tile.draft && "opacity-60")}>
        <span className="block truncate font-medium text-ink">{tile.title}</span>
        <span className="block truncate text-xs text-soft">{tile.subtitle}</span>
      </span>
    </>
  );
}

interface TileProps {
  tile: ProjectTile;
  position: number;
  total: number;
  busy: boolean;
  onMove: (move: Move) => void;
}

function Tile({ tile, position, total, busy, onMove }: TileProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: tile.id });
  const first = position === 1;
  const last = position === total;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex flex-col rounded-2xl border border-border bg-raised p-2.5 shadow-[var(--shadow-card)]",
        isDragging && "opacity-40",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move ${tile.title}, position ${position} of ${total}. Press space, then the arrow keys. On a touch screen, press and hold, then drag.`}
        className="block cursor-grab touch-manipulation select-none rounded-xl [-webkit-touch-callout:none] text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing"
      >
        <CardBody tile={tile} position={position} />
      </button>
      <span className="mt-2 flex items-center justify-between gap-1 border-t border-border pt-2">
        <span className="flex">
          <Button type="button" variant="ghost" size="icon" className="min-h-11 sm:min-h-0" aria-label={`Move ${tile.title} to the start`} disabled={first || busy} onClick={() => onMove("first")}>
            <ArrowUpToLine className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="min-h-11 sm:min-h-0" aria-label={`Move ${tile.title} one place earlier`} disabled={first || busy} onClick={() => onMove("back")}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="min-h-11 sm:min-h-0" aria-label={`Move ${tile.title} one place later`} disabled={last || busy} onClick={() => onMove("forward")}>
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="min-h-11 sm:min-h-0" aria-label={`Move ${tile.title} to the end`} disabled={last || busy} onClick={() => onMove("last")}>
            <ArrowDownToLine className="size-4" aria-hidden="true" />
          </Button>
        </span>
        <Button asChild variant="ghost" size="icon" className="min-h-11 sm:min-h-0" aria-label={`Edit ${tile.title}`}>
          <Link href={`/admin/projects/${tile.id}`}>
            <Pencil className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      </span>
    </li>
  );
}

function target(index: number, move: Move, length: number): number {
  if (move === "first") return 0;
  if (move === "last") return length - 1;
  return index + (move === "back" ? -1 : 1);
}

/**
 * Every project as a card, in the order the work page and the home page show them. Drag a card (or use its
 * buttons, or the keyboard) to a new place; each move saves at once and goes back if saving fails.
 */
export function ProjectGridSorter({ tiles: initial }: { tiles: ProjectTile[] }) {
  const [tiles, setTiles] = useState(initial);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const sensors = useSensors(
    // Mouse drags after a small move; a finger has to hold still for a moment, so swiping still scrolls the page.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function commit(next: ProjectTile[]) {
    const previous = tiles;
    setTiles(next);
    startTransition(async () => {
      const result = await reorderProjects(next.map((t) => t.id));
      if (!result.ok) {
        setTiles(previous);
        toast.error(result.message ?? "Could not save the order.");
        return;
      }
      toast.success("Order saved.");
    });
  }

  function onDragStart({ active }: DragStartEvent) {
    setActiveId(String(active.id));
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    if (!over || active.id === over.id) return;
    const from = tiles.findIndex((t) => t.id === active.id);
    const to = tiles.findIndex((t) => t.id === over.id);
    if (from >= 0 && to >= 0) commit(arrayMove(tiles, from, to));
  }

  function move(index: number, how: Move) {
    const to = target(index, how, tiles.length);
    if (to !== index && to >= 0 && to < tiles.length) commit(arrayMove(tiles, index, to));
  }

  const activeIndex = activeId ? tiles.findIndex((t) => t.id === activeId) : -1;
  const active = activeIndex >= 0 ? tiles[activeIndex] : null;

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <SortableContext items={tiles.map((t) => t.id)} strategy={rectSortingStrategy}>
        <ol aria-label="Projects in site order" aria-busy={pending} className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
          {tiles.map((t, i) => (
            <Tile key={t.id} tile={t} position={i + 1} total={tiles.length} busy={pending} onMove={(how) => move(i, how)} />
          ))}
        </ol>
      </SortableContext>
      <DragOverlay>
        {active ? (
          <div className="rotate-2 cursor-grabbing rounded-2xl border border-brand-ink/60 bg-raised p-2.5 shadow-[0_24px_48px_-16px_rgb(11_20_48/0.35)]">
            <CardBody tile={active} position={activeIndex + 1} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
