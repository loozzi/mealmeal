import { formatGrams, formatInt } from "@/lib/format";
import type { FriendMeal } from "@/lib/friends-types";

/** A friend's meals of one day (friend meals design §5.2). Long names wrap; numbers never round before display. */
export function FriendMealList({ id, meals }: { id: string; meals: FriendMeal[] }) {
  return (
    <ul id={id} className="flex flex-col gap-3 border-t border-line bg-bg/60 py-3 pr-4 pl-14">
      {meals.map((meal, i) => (
        <li key={i} className="flex flex-col gap-1">
          <div className="flex items-baseline gap-2 text-sm font-medium">
            {meal.time && <span className="shrink-0 tabular-nums text-muted">{meal.time}</span>}
            <span className="min-w-0 flex-1 break-words">{meal.title || "Bữa ăn"}</span>
            <span className="shrink-0 tabular-nums">{formatInt(meal.kcal)} kcal</span>
          </div>
          {meal.items.length > 0 && (
            <ul className="flex flex-col gap-0.5">
              {meal.items.map((item, j) => (
                <li key={j} className="flex items-baseline gap-2 text-[13px] text-muted">
                  <span className="min-w-0 flex-1 break-words">
                    {item.name || "Món ăn"} · <span className="tabular-nums">{formatGrams(item.grams)} g</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{formatInt(item.kcal)}</span>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
