import { devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { addMeal, onboard, signIn, trackErrors, uniqueEmail } from "./helpers";

const opened: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(opened.splice(0).map((context) => context.close()));
});

async function device(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ ...devices["Pixel 7"], baseURL });
  opened.push(context);
  return context.newPage();
}

/** At 360px wide: nothing scrolls sideways and every visible button or link is at least 44×44. */
async function checkNarrowLayout(page: Page) {
  const size = page.viewportSize();
  await page.setViewportSize({ width: 360, height: size?.height ?? 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("main button, main a, header button, header a")]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44))
      .map(({ el, r }) => `${el.textContent?.trim() || el.getAttribute("aria-label")} ${r.width}×${r.height}`),
  );
  expect(small).toEqual([]);
  if (size) await page.setViewportSize(size);
}

const CODE_RE = /^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/;

test("friends see each other's daily calories, goal and shared meals", async ({ browser, baseURL }) => {
  const a = await device(browser, baseURL);
  const b = await device(browser, baseURL);
  const errorsA = trackErrors(a);
  const errorsB = trackErrors(b);

  // A sets a name and gets a code.
  await signIn(a, uniqueEmail("friend-a"));
  await onboard(a);
  await a.getByRole("link", { name: "Bạn bè" }).click();
  await expect(a).toHaveURL(/\/friends$/);
  await expect(a.getByLabel("Tên hiển thị")).toHaveValue("");
  await a.getByLabel("Tên hiển thị").fill("An");
  await a.getByRole("button", { name: "Tiếp tục" }).click();
  const codeText = (await a.getByTestId("my-code").textContent())?.trim() ?? "";
  expect(codeText).toMatch(CODE_RE);
  const code = codeText.replace("-", "");

  // B opens A's invite link before signing in; it survives sign-in and onboarding.
  await b.goto(`/friends?code=${code}`);
  await expect(b).toHaveURL(/\/login$/);
  await signIn(b, uniqueEmail("friend-b"));
  await onboard(b, /\/friends\?code=/);
  await b.getByLabel("Tên hiển thị").fill("Bình");
  await b.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(b.getByLabel("Mã kết bạn")).toHaveValue(codeText);
  await b.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(b.getByText("Đã kết bạn với An")).toBeVisible();
  await expect(b.getByRole("link", { name: /^An/ })).toBeVisible();

  // B eats 500 kcal today.
  await b.goto("/");
  await addMeal(b, "Cơm gà");

  // A sees B's day against B's goal, and the 30-day page.
  await a.goto("/friends");
  const rowB = a.getByRole("link", { name: /Bình/ });
  await expect(rowB).toContainText("500 / 2.000 kcal");
  await checkNarrowLayout(a);
  await rowB.click();
  await expect(a).toHaveURL(/\/friends\/view\?uid=/);
  await expect(a.getByRole("heading", { name: "Bình" })).toBeVisible();
  const days = a.locator('section[aria-labelledby="days-heading"] li');
  await expect(days).toHaveCount(30);
  await expect(days.first()).toContainText("Hôm nay");
  await expect(days.first()).toContainText("500 / 2.000");
  // Meal sharing is off by default: no day opens.
  await expect(a.getByText("Bình chưa bật cho bạn bè xem món ăn.")).toBeVisible();
  await expect(a.locator("main [aria-expanded]")).toHaveCount(0);
  await checkNarrowLayout(a);

  // B turns on meal sharing; A reloads and opens today.
  await b.goto("/friends");
  const sharing = b.getByRole("switch", { name: /Cho bạn bè xem món ăn/ });
  await expect(sharing).toHaveAttribute("aria-checked", "false");
  await sharing.click();
  await expect(sharing).toHaveAttribute("aria-checked", "true");
  await checkNarrowLayout(b);
  await a.reload();
  await expect(days).toHaveCount(30);
  await expect(a.getByText("Bình chưa bật cho bạn bè xem món ăn.")).toHaveCount(0);
  const today = days.first().getByRole("button");
  await expect(today).toHaveAttribute("aria-expanded", "false");
  await today.click();
  await expect(today).toHaveAttribute("aria-expanded", "true");
  const todayMeals = days.first();
  await expect(todayMeals).toContainText("Cơm gà");
  await expect(todayMeals).toContainText("500 kcal");
  await expect(todayMeals).toContainText("Cơm trắng · 200 g");
  await expect(todayMeals).toContainText("Gà áp chảo · 150 g");
  await expect(todayMeals).not.toContainText("Bữa ăn");
  await checkNarrowLayout(a);

  // A unfriends B; neither sees the other any more.
  await a.getByRole("button", { name: "Hủy kết bạn" }).click();
  await a.getByRole("dialog").getByRole("button", { name: "Hủy kết bạn" }).click();
  await expect(a).toHaveURL(/\/friends$/);
  await expect(a.getByText("Chưa có bạn bè.", { exact: false })).toBeVisible();
  await b.goto("/friends");
  await expect(b.getByText("Chưa có bạn bè.", { exact: false })).toBeVisible();
  await expect(b.getByRole("link", { name: /^An/ })).toHaveCount(0);

  expect([...errorsA, ...errorsB]).toEqual([]);

  // A's own code is refused (the browser logs the 400 response as a console error).
  await a.getByLabel("Mã kết bạn").fill(codeText);
  await a.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(a.getByText("Đây là mã của chính bạn.")).toBeVisible();
  expect(errorsA).toEqual([expect.stringContaining("status of 400")]);
  expect(errorsB).toEqual([]);
});

test("Tải lại after midnight asks for the new day", async ({ browser, baseURL }) => {
  const page = await device(browser, baseURL);
  const errors = trackErrors(page);
  await page.clock.install({ time: new Date() });
  await signIn(page, uniqueEmail("midnight"));
  await onboard(page);
  await page.goto("/friends");
  await page.getByLabel("Tên hiển thị").fill("Cú đêm");
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Chưa có bạn bè.", { exact: false })).toBeVisible();

  await page.clock.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
  const tomorrow = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.url().includes("/api/friends?") && r.method() === "GET"),
    page.getByRole("button", { name: "Tải lại" }).click(),
  ]);
  expect(new URL(request.url()).searchParams.get("today")).toBe(tomorrow);
  expect(errors).toEqual([]);
});
