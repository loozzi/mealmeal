"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FriendDayList } from "@/components/friends/FriendDayList";
import { Button } from "@/components/ui/Button";
import { ErrorNote } from "@/components/ui/ErrorNote";
import { PageHeader } from "@/components/ui/PageHeader";
import { AdminClientError, fetchAdminUserDays, type AdminClientCode } from "@/lib/admin-client";
import { ADMIN_ERROR_MESSAGE, type AdminUserDays } from "@/lib/admin-types";
import { todayKey, type DateKey } from "@/lib/dates";

const SKELETON = "animate-pulse rounded-md bg-line/70 motion-reduce:animate-none";
const MAIN = "flex flex-col gap-4 px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]";
const GENERIC_ERROR = "Không tải được số liệu. Hãy thử lại.";

type Result = { uid: string; nonce: number; today: DateKey; data?: AdminUserDays; error?: { code: AdminClientCode; message?: string } };

/** /admin/user?uid= (admin meals design §4): one user's last 30 days and meals. */
export function AdminUserScreen() {
  const router = useRouter();
  const uid = useSearchParams().get("uid");
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!uid) router.replace("/admin");
  }, [uid, router]);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    const today = todayKey();
    fetchAdminUserDays(uid, today).then(
      (data) => live && setResult({ uid, nonce, today, data }),
      (err: unknown) => {
        if (!live) return;
        const e = err instanceof AdminClientError ? err : new AdminClientError("ADMIN_ERROR");
        setResult({ uid, nonce, today, error: { code: e.code, message: e.serverMessage } });
      },
    );
    return () => {
      live = false;
    };
  }, [uid, nonce]);

  const sameUser = result?.uid === uid;
  const loading = !sameUser || result?.nonce !== nonce;
  const error = loading ? undefined : result?.error;
  // Kept while a refresh of the same user loads, so the page does not jump.
  const data = sameUser ? result?.data : undefined;
  const title = data ? (data.email ?? "Tài khoản đã xóa") : "Người dùng";

  const refresh = (
    <button
      type="button"
      aria-label="Làm mới"
      onClick={() => setNonce((n) => n + 1)}
      className="inline-flex size-11 items-center justify-center rounded-full active:bg-line/60"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 11a8 8 0 1 0-2.3 5.7" />
        <path d="M20 4v7h-7" />
      </svg>
    </button>
  );

  let content;
  if (!uid) {
    content = null;
  } else if (error?.code === "FORBIDDEN") {
    content = (
      <>
        <p>{ADMIN_ERROR_MESSAGE.FORBIDDEN}</p>
        <Link href="/" className="inline-flex min-h-11 items-center self-start font-semibold underline">
          Về trang chính
        </Link>
      </>
    );
  } else if (error) {
    content = (
      <>
        <ErrorNote message={error.code === "ADMIN_UNAVAILABLE" ? error.message || ADMIN_ERROR_MESSAGE.ADMIN_UNAVAILABLE : GENERIC_ERROR} />
        <Button variant="secondary" className="self-start" onClick={() => setNonce((n) => n + 1)}>
          Thử lại
        </Button>
      </>
    );
  } else if (!data) {
    content = (
      <div aria-busy className="flex flex-col gap-2">
        <span className={`${SKELETON} h-5 w-36`} />
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`${SKELETON} h-12 w-full !rounded-xl`} />
        ))}
      </div>
    );
  } else {
    content = (
      <section aria-labelledby="days-heading" aria-busy={loading || undefined} className={`transition-opacity ${loading ? "opacity-60" : ""}`}>
        <h2 id="days-heading" className="text-[15px] font-semibold">
          30 ngày gần nhất
        </h2>
        {/* Keyed by load: every reload starts with all days closed. */}
        <FriendDayList key={result!.nonce} days={data.days} meals={data.meals} today={result!.today} />
        <p className="mt-2 text-[13px] text-muted">Số liệu do AI ước tính và người dùng tự ghi.</p>
      </section>
    );
  }

  return (
    <>
      <PageHeader title={title} backHref="/admin" right={uid && error?.code !== "FORBIDDEN" ? refresh : undefined} />
      <main className={MAIN}>{content}</main>
    </>
  );
}
