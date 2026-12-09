"use client";

import { Suspense } from "react";
import { FriendDaysScreen } from "@/components/friends/FriendDaysScreen";
import { PageHeader } from "@/components/ui/PageHeader";

export default function FriendViewPage() {
  return (
    // FriendDaysScreen reads ?uid= with useSearchParams.
    <Suspense fallback={<PageHeader title="Bạn bè" backHref="/friends" />}>
      <FriendDaysScreen />
    </Suspense>
  );
}
