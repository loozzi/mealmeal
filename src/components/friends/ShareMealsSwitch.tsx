"use client";

import { useState } from "react";
import { ErrorNote } from "@/components/ui/ErrorNote";
import { friendsErrorMessage, setShareMeals } from "@/lib/friends-client";

const LABEL = "Cho bạn bè xem món ăn";
const HINT = "Bạn bè sẽ thấy giờ ăn, tên món, gram và kcal từng món. Không thấy ảnh hay ghi chú.";

/** Friend meals design §5.1: the value changes only after the server saved it. */
export function ShareMealsSwitch({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    setSaving(true);
    setError(null);
    try {
      onChange((await setShareMeals(!value)).shareMeals);
    } catch (err) {
      setError(friendsErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-busy={saving}
        aria-describedby="share-meals-hint"
        disabled={saving}
        onClick={() => void toggle()}
        className="-mx-2 flex min-h-11 items-center gap-3 rounded-xl px-2 text-left active:bg-line/60 disabled:opacity-70"
      >
        <span className="min-w-0 flex-1 text-[15px] font-medium">{LABEL}</span>
        <span
          aria-hidden
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors motion-reduce:transition-none ${value ? "bg-brand" : "bg-line"}`}
        >
          <span
            className={`absolute left-0.5 size-6 rounded-full bg-card shadow transition-transform motion-reduce:transition-none ${value ? "translate-x-5" : ""}`}
          />
        </span>
      </button>
      <p id="share-meals-hint" className="text-xs text-muted">
        {HINT}
      </p>
      <ErrorNote message={error} />
    </div>
  );
}
