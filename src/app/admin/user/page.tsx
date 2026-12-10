"use client";

import { Suspense } from "react";
import { AdminUserScreen } from "@/components/admin/AdminUserScreen";
import { PageHeader } from "@/components/ui/PageHeader";

export default function AdminUserPage() {
  return (
    // AdminUserScreen reads ?uid= with useSearchParams.
    <Suspense fallback={<PageHeader title="Người dùng" backHref="/admin" />}>
      <AdminUserScreen />
    </Suspense>
  );
}
