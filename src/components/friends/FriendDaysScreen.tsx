"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNote } from "@/components/ui/ErrorNote";
import { PageHeader } from "@/components/ui/PageHeader";
import { todayKey, type DateKey } from "@/lib/dates";
import { formatFriendDayLabel } from "@/lib/format";
import { FriendsClientError, fetchFriendDays, friendsErrorMessage, removeFriend } from "@/lib/friends-client";
import type { FriendDaysResponse } from "@/lib/friends-types";
import { FriendRow } from "./FriendRow";

const SKELETON = "animate-pulse rounded-md bg-line/70 motion-reduce:animate-none";
const MAIN = "flex flex-col gap-4 px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]";

type Result = { nonce: number; data?: FriendDaysResponse; error?: { notFriend: boolean; message: string } };

/** /friends/view?uid= (friends design §7.3): a friend's last 30 days, and unfriending. */
export function FriendDaysScreen() {
  const router = useRouter();
  const uid = useSearchParams().get("uid");
  // Behind AppGate this never renders on the server, so the visitor's own clock decides "today".
  const [today] = useState<DateKey>(() => todayKey());
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) router.replace("/friends");
  }, [uid, router]);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    fetchFriendDays(uid, today).then(
      (data) => live && setResult({ nonce, data }),
      (err: unknown) =>
        live &&
        setResult({
          nonce,
          error: {
            notFriend: err instanceof FriendsClientError && err.code === "NOT_FRIEND",
            message: friendsErrorMessage(err),
          },
        }),
    );
    return () => {
      live = false;
    };
  }, [uid, today, nonce]);

  const loading = result?.nonce !== nonce;
  const data = result?.data;
  const error = loading ? undefined : result?.error;
  const name = data?.displayName;

  const unfriend = async () => {
    if (!uid) return;
    setConfirm(false);
    setRemoving(true);
    setRemoveError(null);
    try {
      await removeFriend(uid);
      router.replace("/friends");
    } catch (err) {
      setRemoveError(friendsErrorMessage(err));
      setRemoving(false);
    }
  };

  let content;
  if (!uid) {
    content = null;
  } else if (error?.notFriend) {
    content = (
      <>
        <p role="alert" className="text-[15px] text-muted">
          Hai bạn không còn là bạn bè.
        </p>
        <Button variant="secondary" onClick={() => router.replace("/friends")}>
          Về danh sách bạn bè
        </Button>
      </>
    );
  } else if (error) {
    content = (
      <>
        <ErrorNote message={error.message} />
        <Button variant="secondary" onClick={() => setNonce((n) => n + 1)}>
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
      <>
        <section aria-labelledby="days-heading">
          <h2 id="days-heading" className="text-[15px] font-semibold">
            30 ngày gần nhất
          </h2>
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            {data.days.map((day) => (
              <li key={day.date}>
                <FriendRow label={formatFriendDayLabel(day.date, today)} day={day} emptyText="—" />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] text-muted">Số liệu do AI ước tính và người dùng tự ghi.</p>
        </section>
        <div className="flex flex-col gap-2 border-t border-line pt-5">
          <ErrorNote message={removeError} />
          <Button variant="secondary" className="w-full text-brand" loading={removing} onClick={() => setConfirm(true)}>
            Hủy kết bạn
          </Button>
        </div>
        <ConfirmDialog
          open={confirm}
          title="Hủy kết bạn?"
          message={`Hủy kết bạn với ${data.displayName}? Hai bạn sẽ không xem được calories của nhau nữa.`}
          confirmLabel="Hủy kết bạn"
          danger
          onConfirm={() => void unfriend()}
          onCancel={() => setConfirm(false)}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader title={name ?? "Bạn bè"} backHref="/friends" />
      <main className={MAIN}>{content}</main>
    </>
  );
}
