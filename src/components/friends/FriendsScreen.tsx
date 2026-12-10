"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNote } from "@/components/ui/ErrorNote";
import { Field, INPUT_CLASS, fieldAria } from "@/components/ui/Field";
import { todayKey } from "@/lib/dates";
import {
  addFriendByCode,
  fetchFriends,
  friendsErrorMessage,
  rotateFriendCode,
  saveDisplayName,
} from "@/lib/friends-client";
import {
  DISPLAY_NAME_MAX,
  FRIENDS_ERROR_MESSAGE,
  formatFriendCode,
  normalizeDisplayName,
  normalizeFriendCode,
  type FriendsOverview,
} from "@/lib/friends-types";
import { clearInvite } from "@/lib/pending-invite";
import { FriendRow } from "./FriendRow";
import { ShareMealsSwitch } from "./ShareMealsSwitch";

const SKELETON = "animate-pulse rounded-md bg-line/70 motion-reduce:animate-none";
const ICON_BUTTON = "inline-flex size-11 items-center justify-center rounded-full active:bg-line/60 disabled:opacity-45";

const NAME_HINT = "Bạn bè chỉ thấy tên này cùng calories đã nạp và mục tiêu mỗi ngày của bạn.";

type Me = NonNullable<FriendsOverview["me"]>;
type MePatch = Partial<Me>;

/** /friends (friends design §7.2): own profile and code, add by code, today's list. */
export function FriendsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<{ nonce: number; error: string | null } | null>(null);
  const loading = result?.nonce !== nonce;
  const loadError = loading ? null : (result?.error ?? null);
  const load = () => setNonce((n) => n + 1);

  // An invite link fills the box (never submits it).
  const urlCode = params.get("code");
  const [codeInput, setCodeInput] = useState(() => {
    const code = urlCode ? normalizeFriendCode(urlCode) : null;
    return code ? formatFriendCode(code) : "";
  });
  // The box now holds the invite; the copy kept through sign-in is no longer needed.
  useEffect(() => clearInvite(), []);

  useEffect(() => {
    let live = true;
    // Read the clock on every load: a page left open past midnight must ask for the new day.
    fetchFriends(todayKey()).then(
      (overview) => {
        if (!live) return;
        setData(overview);
        setResult({ nonce, error: null });
      },
      (err: unknown) => live && setResult({ nonce, error: friendsErrorMessage(err) }),
    );
    return () => {
      live = false;
    };
  }, [nonce]);

  // Each result patches only what it returned: name and code results carry no `shareMeals`.
  const setMe = (patch: MePatch) =>
    setData((d) => ({ friends: d?.friends ?? [], me: { displayName: "", code: "", shareMeals: false, ...d?.me, ...patch } }));

  let content;
  if (!data) {
    content = loadError ? (
      <div className="flex flex-col gap-3">
        <ErrorNote message={loadError} />
        <Button variant="secondary" loading={loading} onClick={load}>
          Thử lại
        </Button>
      </div>
    ) : (
      <Skeleton />
    );
  } else if (!data.me) {
    content = <NameSetup onSaved={setMe} />;
  } else {
    content = (
      <>
        <Profile me={data.me} onChange={setMe} />
        <AddFriend
          value={codeInput}
          onChange={setCodeInput}
          onAdded={() => {
            load();
            if (urlCode) router.replace("/friends");
          }}
        />
        <section aria-labelledby="today-heading" className="border-t border-line pt-5">
          <div className="-mr-2 flex items-center">
            <h2 id="today-heading" className="flex-1 text-[15px] font-semibold">
              Hôm nay
            </h2>
            <button type="button" aria-label="Tải lại" className={ICON_BUTTON} disabled={loading} onClick={load}>
              <svg aria-hidden viewBox="0 0 24 24" className={`size-5 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 11a8 8 0 1 0-2.3 5.7" />
                <path d="M20 4v7h-7" />
              </svg>
            </button>
          </div>
          {loadError && <ErrorNote message={loadError} />}
          {data.friends.length === 0 ? (
            <p className="mt-2 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[15px] text-muted">
              Chưa có bạn bè. Gửi mã của bạn cho người khác hoặc nhập mã của họ.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
              {data.friends.map((f) => (
                <li key={f.uid}>
                  <FriendRow label={f.displayName} day={f.today} href={`/friends/view?uid=${encodeURIComponent(f.uid)}`} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </>
    );
  }

  return <main className="flex flex-col gap-6 px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]">{content}</main>;
}

function Skeleton() {
  return (
    <div aria-busy className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <span className={`${SKELETON} h-6 w-32`} />
        <span className={`${SKELETON} h-5 w-44`} />
        <span className={`${SKELETON} h-11 w-full !rounded-xl`} />
      </div>
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`${SKELETON} h-12 w-full !rounded-xl`} />
        ))}
      </div>
    </div>
  );
}

/** Shared by first setup and later renames. Returns the saved profile or shows the error. */
function useNameSave(onSaved: (me: MePatch) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (raw: string) => {
    const name = normalizeDisplayName(raw);
    if (!name) {
      setError(FRIENDS_ERROR_MESSAGE.INVALID_NAME);
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveDisplayName(name));
      return true;
    } catch (err) {
      setError(friendsErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, save, clearError: () => setError(null) };
}

function NameSetup({ onSaved }: { onSaved: (me: MePatch) => void }) {
  // Starts empty on purpose: the name on the server is always one the user typed.
  const [name, setName] = useState("");
  const { busy, error, save } = useNameSave(onSaved);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(name);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-lg font-semibold">Đặt tên để bạn bè nhận ra bạn</p>
      <Field
        label="Tên hiển thị"
        htmlFor="display-name"
        error={error ?? undefined}
        hint={NAME_HINT}
      >
        <input
          {...fieldAria("display-name", { error: error ?? undefined, hint: NAME_HINT })}
          className={INPUT_CLASS}
          placeholder="Ví dụ: Thảo"
          maxLength={DISPLAY_NAME_MAX * 2}
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Button type="submit" loading={busy} className="w-full">
        Tiếp tục
      </Button>
    </form>
  );
}

function Profile({ me, onChange }: { me: Me; onChange: (me: MePatch) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const names = useNameSave(onChange);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const share = async () => {
    setNote(null);
    setError(null);
    const url = `${window.location.origin}/friends?code=${me.code}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Kết bạn trên MealMeal",
          text: `Mã kết bạn của mình trên MealMeal: ${formatFriendCode(me.code)}`,
          url,
        });
      } catch {
        // Closing the share sheet is not an error.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setNote("Đã chép link");
    } catch {
      setError("Không chép được link. Hãy gửi mã cho bạn bè.");
    }
  };

  const rotate = async () => {
    setConfirmRotate(false);
    setRotating(true);
    setNote(null);
    setError(null);
    try {
      onChange(await rotateFriendCode());
    } catch (err) {
      setError(friendsErrorMessage(err));
    } finally {
      setRotating(false);
    }
  };

  return (
    <section aria-label="Hồ sơ của bạn" className="flex flex-col gap-3">
      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await names.save(draft)) setEditing(false);
          }}
        >
          <Field label="Tên hiển thị" htmlFor="edit-name" error={names.error ?? undefined}>
            <input
              {...fieldAria("edit-name", { error: names.error ?? undefined })}
              className={INPUT_CLASS}
              maxLength={DISPLAY_NAME_MAX * 2}
              autoComplete="off"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </Field>
          <div className="flex gap-3">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => {
                setEditing(false);
                names.clearError();
              }}
            >
              Hủy
            </Button>
            <Button type="submit" loading={names.busy} className="flex-1">
              Lưu
            </Button>
          </div>
        </form>
      ) : (
        <div className="-mr-2 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-lg font-semibold">{me.displayName}</p>
          <Button
            variant="ghost"
            onClick={() => {
              setDraft(me.displayName);
              setEditing(true);
            }}
          >
            Sửa
          </Button>
        </div>
      )}
      <p className="text-[15px] text-muted">
        Mã của bạn{" "}
        <span className="ml-1 font-mono text-lg font-semibold tracking-wider text-ink" data-testid="my-code">
          {formatFriendCode(me.code)}
        </span>
      </p>
      <div className="flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={() => void share()}>
          Chia sẻ mã
        </Button>
        <Button variant="secondary" className="flex-1" loading={rotating} onClick={() => setConfirmRotate(true)}>
          Đổi mã
        </Button>
      </div>
      {note && (
        <p role="status" className="text-sm text-muted">
          {note}
        </p>
      )}
      <ErrorNote message={error} />
      <ShareMealsSwitch value={me.shareMeals} onChange={(shareMeals) => onChange({ shareMeals })} />
      <ConfirmDialog
        open={confirmRotate}
        title="Đổi mã kết bạn?"
        message="Mã cũ sẽ không dùng được nữa. Bạn bè hiện có vẫn giữ nguyên."
        confirmLabel="Đổi mã"
        onConfirm={() => void rotate()}
        onCancel={() => setConfirmRotate(false)}
      />
    </section>
  );
}

function AddFriend({ value, onChange, onAdded }: { value: string; onChange: (v: string) => void; onAdded: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setAdded(null);
    if (!normalizeFriendCode(value)) {
      setError(FRIENDS_ERROR_MESSAGE.INVALID_CODE);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const friend = await addFriendByCode(value);
      onChange("");
      setAdded(`Đã kết bạn với ${friend.displayName}`);
      onAdded();
    } catch (err) {
      setError(friendsErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="add-heading" className="flex flex-col gap-2 border-t border-line pt-5">
      <h2 id="add-heading" className="text-[15px] font-semibold">
        Thêm bạn
      </h2>
      <form onSubmit={submit} className="flex gap-2">
        <input
          aria-label="Mã kết bạn"
          aria-invalid={error ? true : undefined}
          className={`${INPUT_CLASS} min-w-0 flex-1 font-mono uppercase tracking-wider`}
          placeholder="Nhập mã…"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={12}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setError(null);
          }}
        />
        <Button type="submit" loading={busy} className="shrink-0">
          Thêm
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-[13px] text-brand">
          {error}
        </p>
      )}
      {added && (
        <p role="status" className="text-sm text-ink">
          {added}
        </p>
      )}
    </section>
  );
}
