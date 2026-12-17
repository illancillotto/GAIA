"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { PostaSearch } from "@/features/posta/PostaSearch";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";

export default function PostaPage() {
  const { currentUser } = useSessionBootstrap();
  return <ProtectedPage title="Posta" description="Copia in GAIA delle PEC e delle email: cerca, leggi, scarica." breadcrumb="Posta" requiredModule="posta">
    <PostaSearch isSuperAdmin={currentUser?.role === "super_admin"} />
  </ProtectedPage>;
}
