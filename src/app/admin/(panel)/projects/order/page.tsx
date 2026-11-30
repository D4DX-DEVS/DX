import { FolderKanban } from "@/components/icons";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { CardGridSkeleton } from "@/components/admin/skeletons";
import { EmptyState } from "@/components/admin/states";
import { listProjectsInOrder } from "@/lib/data/admin/projects";
import { ProjectGridSorter, type ProjectTile } from "../_components/project-grid-sorter";

export const metadata: Metadata = { title: "Arrange projects" };

async function Sorter() {
  const rows = await listProjectsInOrder();
  if (rows.length === 0) {
    return <EmptyState icon={FolderKanban} title="No projects yet" description="Add a project first, then arrange them." action={{ href: "/admin/projects/new", label: "New project" }} />;
  }
  const tiles: ProjectTile[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: [r.client, r.category].filter(Boolean).join(" · "),
    coverUrl: r.cover_url,
    featured: r.featured === 1 && r.status === "published",
    draft: r.status === "draft",
  }));
  return <ProjectGridSorter tiles={tiles} />;
}

export default function ArrangeProjectsPage() {
  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        title="Arrange projects"
        description="Drag a card to a new place, or use its buttons. The work page shows projects in this order, and the home page shows the ones marked Home in the same order. Each move saves at once."
        back={{ href: "/admin/projects", label: "Projects" }}
      />
      <Suspense fallback={<CardGridSkeleton />}>
        <Sorter />
      </Suspense>
    </div>
  );
}
