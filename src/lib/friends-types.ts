import type { DateKey } from "./dates";
import type { GoalMode } from "./types";

/** 32 characters without 0, 1, I, O so codes are easy to read aloud. */
export const FRIEND_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const FRIEND_CODE_LENGTH = 6;
export const MAX_FRIENDS = 50;
export const DISPLAY_NAME_MAX = 30;
export const FRIEND_DAYS = 30;

export type FriendsErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "INVALID_NAME"
  | "INVALID_CODE"
  | "NO_PROFILE"
  | "CODE_NOT_FOUND"
  | "SELF"
  | "LIMIT_REACHED"
  | "FRIEND_LIMIT_REACHED"
  | "NOT_FRIEND"
  | "RATE_LIMITED"
  | "SERVER_ERROR";

export const FRIENDS_ERROR_STATUS: Record<FriendsErrorCode, number> = {
  UNAUTHENTICATED: 401,
  INVALID_INPUT: 400,
  INVALID_NAME: 400,
  INVALID_CODE: 400,
  NO_PROFILE: 409,
  CODE_NOT_FOUND: 404,
  SELF: 400,
  LIMIT_REACHED: 409,
  FRIEND_LIMIT_REACHED: 409,
  NOT_FRIEND: 404,
  RATE_LIMITED: 429,
  SERVER_ERROR: 500,
};

export const FRIENDS_ERROR_MESSAGE: Record<FriendsErrorCode | "NETWORK", string> = {
  UNAUTHENTICATED: "Phiên đăng nhập đã hết. Hãy đăng nhập lại.",
  INVALID_INPUT: "Dữ liệu gửi lên không hợp lệ.",
  INVALID_NAME: "Tên hiển thị dài 1–30 ký tự.",
  INVALID_CODE: "Mã kết bạn gồm 6 ký tự, ví dụ ABC-234.",
  NO_PROFILE: "Hãy đặt tên hiển thị trước.",
  CODE_NOT_FOUND: "Không tìm thấy mã này. Hãy kiểm tra lại.",
  SELF: "Đây là mã của chính bạn.",
  LIMIT_REACHED: "Bạn đã có 50 bạn, hãy hủy bớt trước khi thêm.",
  FRIEND_LIMIT_REACHED: "Người này đã đủ 50 bạn.",
  NOT_FRIEND: "Hai bạn không còn là bạn bè.",
  RATE_LIMITED: "Bạn thử quá nhiều lần. Hãy đợi một lát.",
  SERVER_ERROR: "Có lỗi xảy ra. Hãy thử lại.",
  NETWORK: "Không có kết nối mạng.",
};

export const FRIENDS_ERROR_CODES = Object.keys(FRIENDS_ERROR_STATUS) as FriendsErrorCode[];

export type FriendDay = {
  date: DateKey;
  /** kcal, unrounded */
  consumed: number;
  mealCount: number;
  target: number | null;
  mode: GoalMode | null;
};

export type FriendsOverview = {
  me: { displayName: string; code: string; shareMeals: boolean } | null;
  friends: Array<{ uid: string; displayName: string; since: string; today: FriendDay }>;
};

/** kcal unrounded. */
export type FriendMealItem = { name: string; grams: number; kcal: number };
export type FriendMeal = { time: string; title: string; kcal: number; items: FriendMealItem[] };

export type FriendDaysResponse = {
  uid: string;
  displayName: string;
  /** The friend turned on "Cho bạn bè xem món ăn". */
  sharesMeals: boolean;
  days: FriendDay[];
  /** Present only when `sharesMeals`; days without meals have no key. */
  meals?: Record<DateKey, FriendMeal[]>;
};

const CODE_RE = new RegExp(`^[${FRIEND_CODE_ALPHABET}]{${FRIEND_CODE_LENGTH}}$`);

/** Removes whitespace and dashes and uppercases; null unless 6 characters from the alphabet remain. */
export function normalizeFriendCode(raw: string): string | null {
  const code = raw.replace(/[\s-]/g, "").toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

/** "ABC234" → "ABC-234"; display only, codes are stored without the dash. */
export function formatFriendCode(code: string): string {
  return `${code.slice(0, 3)}-${code.slice(3)}`;
}

/** NFC, whitespace collapsed and trimmed, 1–30 code points, no control characters; otherwise null. */
export function normalizeDisplayName(raw: string): string | null {
  const name = raw.normalize("NFC").replace(/\s+/gu, " ").trim();
  const length = [...name].length;
  if (length < 1 || length > DISPLAY_NAME_MAX) return null;
  if (/\p{Cc}/u.test(name)) return null;
  return name;
}
