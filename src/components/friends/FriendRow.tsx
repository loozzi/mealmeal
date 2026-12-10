import Link from "next/link";
import { DayCircle } from "@/components/calendar/DayCircle";
import { dayStatus, type DayStatus } from "@/lib/day-status";
import { formatInt } from "@/lib/format";
import type { FriendDay } from "@/lib/friends-types";

export function friendStatus(day: FriendDay): DayStatus {
  if (day.target !== null && day.mode !== null) {
    return dayStatus({ mealCount: day.mealCount, consumed: day.consumed, target: day.target, mode: day.mode });
  }
  return { kind: "empty", fill: 0, consumed: day.consumed, target: 0, delta: 0 };
}

function kcalText(day: FriendDay, emptyText: string): string {
  if (day.mealCount === 0) return emptyText;
  return day.target !== null
    ? `${formatInt(day.consumed)} / ${formatInt(day.target)} kcal`
    : `${formatInt(day.consumed)} kcal`;
}

type Props = {
  /** A friend's name on /friends, a day label on /friends/view. */
  label: string;
  day: FriendDay;
  href?: string;
  emptyText?: string;
  /** With `onToggle` the row is a disclosure button for the element `controls`. */
  onToggle?: () => void;
  expanded?: boolean;
  controls?: string;
};

/** One line: status circle, label, kcal eaten against the goal. A link when `href` is given. */
export function FriendRow({ label, day, href, emptyText = "Chưa ghi bữa nào", onToggle, expanded = false, controls }: Props) {
  const body = (
    <>
      <DayCircle status={friendStatus(day)} size={28} />
      <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{label}</span>
      <span className={`shrink-0 text-sm tabular-nums ${day.mealCount === 0 ? "text-muted" : "text-ink"}`}>
        {kcalText(day, emptyText)}
      </span>
    </>
  );
  const row = "flex min-h-12 items-center gap-3 px-4 py-2";
  const chevron = (className = "") => (
    <svg aria-hidden viewBox="0 0 24 24" className={`-mr-1 size-5 shrink-0 text-muted ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
  if (onToggle) {
    return (
      <button type="button" aria-expanded={expanded} aria-controls={controls} onClick={onToggle} className={`${row} w-full text-left active:bg-line/60`}>
        {body}
        {chevron(`transition-transform motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`)}
      </button>
    );
  }
  if (!href) return <div className={row}>{body}</div>;
  return (
    <Link href={href} className={`${row} active:bg-line/60`}>
      {body}
      {chevron()}
    </Link>
  );
}
