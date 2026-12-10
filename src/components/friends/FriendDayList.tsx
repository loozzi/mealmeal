"use client";

import { useState } from "react";
import type { DateKey } from "@/lib/dates";
import { formatFriendDayLabel } from "@/lib/format";
import type { FriendDay, FriendMeal } from "@/lib/friends-types";
import { FriendMealList } from "./FriendMealList";
import { FriendRow } from "./FriendRow";

type Props = {
  days: FriendDay[];
  /** Absent when the meals may not be shown; then no row opens. */
  meals?: Record<DateKey, FriendMeal[]>;
  /** The day the load asked for, for the "Hôm nay" label. */
  today: DateKey;
};

/** 30 day rows, newest first; a day with meals opens to show them (friend meals design §5.2). Starts all closed. */
export function FriendDayList({ days, meals, today }: Props) {
  const [open, setOpen] = useState<ReadonlySet<DateKey>>(() => new Set());
  const toggle = (date: DateKey) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(date)) next.add(date);
      return next;
    });
  return (
    <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
      {days.map((day) => {
        const dayMeals = meals?.[day.date];
        const label = formatFriendDayLabel(day.date, today);
        if (!dayMeals) {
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
            {expanded && <FriendMealList id={listId} meals={dayMeals} />}
          </li>
        );
      })}
    </ul>
  );
}
