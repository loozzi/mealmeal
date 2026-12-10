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
import { FriendMealList } from "./FriendMealList";
import { FriendRow } from "./FriendRow";

const SKELETON = "animate-pulse rounded-md bg-line/70 motion-reduce:animate-none";
const MAIN = "flex flex-col gap-4 px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]";

/** `today` is the day the load asked for, so the "Hôm nay" label matches the numbers shown. */
type Result = { nonce: number; today: DateKey; data?: FriendDaysResponse; error?: { notFriend: boolean; message: string } };

/** /friends/view?uid= (friends design §7.3): a friend's last 30 days, and unfriending. */
export function FriendDaysScreen() {
  const router = useRouter();
  const uid = useSearchParams().get("uid");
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
    // Read the clock on every load: a page left open past midnight must ask for the new day.
    const today = todayKey();
    fetchFriendDays(uid, today).then(
      (data) => live && setResult({ nonce, today, data }),
      (err: unknown) =>
        live &&
        setResult({
          nonce,
          today,
          error: {
            notFriend: err instanceof FriendsClientError && err.code === "NOT_FRIEND",
            message: friendsErrorMessage(err),
          },
        }),
    );
    return () => {
      live = false;
    };
  }, [uid, nonce]);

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
          {!data.sharesMeals && (
            <p className="mt-1 text-[13px] text-muted">{data.displayName} chưa bật cho bạn bè xem món ăn.</p>
          )}
          {/* Keyed by load: every reload starts with all days closed. */}
          <DayList key={result.nonce} data={data} today={result.today} />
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

function DayList({ data, today }: { data: FriendDaysResponse; today: DateKey }) {
  const [open, setOpen] = useState<ReadonlySet<DateKey>>(() => new Set());
  const toggle = (date: DateKey) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(date)) next.add(date);
      return next;
    });
  return (
    <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
      {data.days.map((day) => {
        const meals = data.meals?.[day.date];
        const label = formatFriendDayLabel(day.date, today);
        if (!meals) {
          return (
            <li key={day.date}>
              <FriendRow label={label} day={day} emptyText="—" />
            </li>
          );
        }
        const listId = `meals-${day.date}`;
        const expanded = open.has(day.date);
        return (
          <li key={day.date}>
            <FriendRow
              label={label}
              day={day}
              emptyText="—"
              onToggle={() => toggle(day.date)}
              expanded={expanded}
              controls={expanded ? listId : undefined}
            />
            {expanded && <FriendMealList id={listId} meals={meals} />}
          </li>
        );
      })}
    </ul>
  );
}
