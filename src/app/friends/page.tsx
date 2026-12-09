"use client";

import { Suspense } from "react";
import { FriendsScreen } from "@/components/friends/FriendsScreen";
import { PageHeader } from "@/components/ui/PageHeader";

export default function FriendsPage() {
  return (
    <>
      <PageHeader title="Bạn bè" backHref="/" />
      {/* FriendsScreen reads ?code= with useSearchParams. */}
      <Suspense fallback={null}>
        <FriendsScreen />
      </Suspense>
    </>
  );
}
