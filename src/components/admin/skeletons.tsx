import { Skeleton } from "@/components/ui/skeleton";

interface TableSkeletonProps {
  columns: number;
  rows?: number;
}

/** Shaped like the listing table: a header row, then rows with the same column count. */
export function TableSkeleton({ columns, rows = 10 }: TableSkeletonProps) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="overflow-hidden rounded-2xl border border-border bg-raised shadow-[var(--shadow-card)]"
    >
      <div
        className="grid gap-4 border-b border-border px-4 py-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: columns }, (_, i) => (
          <Skeleton key={i} className="h-4 w-20" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div
          key={r}
          className="grid gap-4 border-b border-border px-4 py-4 last:border-b-0"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={c === 0 ? "h-4 w-3/4" : "h-4 w-1/2"} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Same footprint as ListToolbar: search box, a filter or two, sort. */
export function ToolbarSkeleton({ filters = 1 }: { filters?: number }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3 sm:flex-row">
      <Skeleton className="h-11 w-full sm:w-72 md:h-9" />
      {Array.from({ length: filters }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full sm:w-44 md:h-9" />
      ))}
      <Skeleton className="h-11 w-full sm:w-52 md:h-9" />
    </div>
  );
}

/** Label-and-control pairs, like the edit forms. */
export function FormSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="space-y-6 rounded-2xl border border-border bg-raised shadow-[var(--shadow-card)] p-4 sm:p-6"
    >
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}
    </div>
  );
}

export function CardsSkeleton({
  count = 4,
  className = "lg:grid-cols-4",
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className={`grid grid-cols-2 gap-3 sm:gap-4 ${className}`}
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="space-y-3 rounded-2xl border border-border bg-raised shadow-[var(--shadow-card)] p-4 sm:p-6"
        >
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-7 w-12" />
        </div>
      ))}
    </div>
  );
}

/** Shaped like the project reorder grid: picture cards with a title, a line and a row of buttons. */
export function CardGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4"
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="space-y-2.5 rounded-2xl border border-border bg-raised p-2.5 shadow-[var(--shadow-card)]"
        >
          <Skeleton className="aspect-[4/3] w-full rounded-xl" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-8 w-full" />
        </div>
      ))}
    </div>
  );
}
