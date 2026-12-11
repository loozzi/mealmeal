# MealMeal

Web app giúp bạn biết một bữa ăn có bao nhiêu calories và chất dinh dưỡng. Chụp ảnh bữa ăn hoặc gõ mô tả khẩu phần, AI ước tính từng món, bạn chỉnh lại khối lượng nếu cần rồi lưu. Trang chính có lịch, mỗi ngày một vòng tròn cho biết đã ăn bao nhiêu so với mục tiêu calories (thâm hụt, giữ cân hoặc bulking). Mỗi bữa ăn có thể xuất thành ảnh để chia sẻ. Có thể kết bạn bằng mã 6 ký tự để xem calories đã ăn mỗi ngày và mục tiêu của nhau (không xem tên món, ảnh hay số liệu khác).

Thiết kế cho điện thoại. Có thể thêm vào màn hình chính như một ứng dụng. Cần đăng nhập bằng Google; dữ liệu theo tài khoản nên mở ở máy nào cũng xem và thêm được.

## Dữ liệu nằm ở đâu

- **Mục tiêu, hồ sơ và bữa ăn** lưu trên Firestore, dưới `users/{uid}` của tài khoản Google đang đăng nhập. Rules (`firestore.rules`) chỉ cho chính chủ đọc/ghi. Firestore giữ bản sao trên máy nên app vẫn dùng được khi mất mạng và tự đồng bộ khi có mạng lại.
- **Ảnh bữa ăn không bao giờ lên server.** Ảnh chỉ lưu trong trình duyệt của máy đã chụp (IndexedDB, bảng `photos`). Mở bữa đó ở máy khác thì thấy dòng "Ảnh chỉ có trên thiết bị đã chụp."
- Dữ liệu của bản cũ (chỉ lưu trên máy) được chuyển lên tài khoản ở lần đăng nhập đầu tiên, một lần duy nhất.
- Đăng xuất xóa bản sao Firestore trên máy; ảnh vẫn ở lại máy.
- Server chỉ kiểm token đăng nhập và chuyển ảnh/mô tả sang nhà cung cấp AI để phân tích. Server không lưu và không ghi log ảnh, mô tả hay email; log chỉ có mã kết quả và thời gian xử lý, không có uid.
- **Số liệu sử dụng AI** (số lượt phân tích, số lượt gọi AI, token vào/ra) được server đếm theo uid và theo ngày giờ Việt Nam, lưu ở Firestore `usageDaily/{ngày}_{uid}` và `usageTotals/{uid}`. Rules chặn mọi truy cập từ app; chỉ server (`firebase-admin`) đọc/ghi. Số liệu này dùng cho trang quản trị.
- **Bạn bè:** tên hiển thị tự đặt, mã kết bạn và danh sách bạn lưu ở Firestore `social/{uid}` (cùng `social/{uid}/friends/{uid bạn}`), `friendCodes/{mã}` và `friendAttempts/{uid}` (đếm lượt thêm bạn). Rules chặn mọi truy cập từ app; chỉ server đọc/ghi. Bạn bè chỉ nhận được tổng calories đã ăn, số bữa và mục tiêu của từng ngày (30 ngày gần nhất), do server tính từ bữa ăn; món ăn chỉ khi chủ tài khoản bật công tắc chia sẻ (cờ `shareMeals` trong `social/{uid}`).

## Chạy trên máy

Cần Node.js 20.9 trở lên.

```bash
npm install
cp .env.example .env.local
# mở .env.local và điền OPENAI_API_KEY, AI_MODEL và 4 biến Firebase (xem bảng bên dưới)
npm run dev
```

Mở http://localhost:3000. Lần đầu sẽ vào trang đăng nhập, rồi trang đặt mục tiêu.

Cần một project Firebase đã làm các bước ở mục "Cài Firebase" bên dưới, và `localhost` nằm trong Authorized domains (Firebase thêm sẵn).

## Biến môi trường

Biến AI, Upstash, service account và admin chỉ dùng ở server. Biến `NEXT_PUBLIC_` duy nhất được phép là 4 biến cấu hình web Firebase; chúng công khai, không phải bí mật. Server tự kiểm token đăng nhập bằng khóa công khai của Google; service account chỉ cần cho số liệu sử dụng và trang quản trị.

| Biến | Bắt buộc | Ý nghĩa |
|---|---|---|
| `OPENAI_API_KEY` | Có | API key của nhà cung cấp AI. |
| `AI_MODEL` | Có | Tên model. Phải đọc được ảnh (vision). |
| `OPENAI_BASE_URL` | Không | Endpoint của nhà cung cấp tương thích OpenAI. Bỏ trống thì dùng OpenAI. |
| `AI_JSON_MODE` | Không | `json_schema` (mặc định) hoặc `json_object` cho nhà cung cấp không hỗ trợ structured output. |
| `UPSTASH_REDIS_REST_URL` | Không, nên có trên production | URL REST của Upstash Redis, dùng để giới hạn lượt gọi. |
| `UPSTASH_REDIS_REST_TOKEN` | Không, nên có trên production | Token REST của Upstash Redis. |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Có | Cấu hình web Firebase. |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Có | Trên production là domain của app (`mealmeal-app.vercel.app`); local dùng `<projectId>.firebaseapp.com`. |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Có | Server dùng để kiểm token. Bắt đầu bằng `demo-` thì app dùng emulator (chỉ cho test). |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Có | Cấu hình web Firebase. |
| `FIREBASE_SERVICE_ACCOUNT_B64` | Có, để ghi và xem số liệu | Base64 của file JSON service account. **Bí mật**: trên Vercel đặt loại Sensitive. Không có thì app vẫn chạy, chỉ không ghi số liệu và trang quản trị báo chưa cấu hình. |
| `ADMIN_EMAILS` | Có, để vào trang quản trị | Email Google của admin, cách nhau bằng dấu phẩy. Không có thì không ai vào được `/admin`. |
| `AI_PRICE_INPUT_PER_1M_USD` | Không | Giá 1 triệu token vào, USD (ví dụ `0.10`). Thiếu thì trang quản trị không tính chi phí. |
| `AI_PRICE_OUTPUT_PER_1M_USD` | Không | Giá 1 triệu token ra, USD. |

Giới hạn lượt gọi phân tích: 10 lượt/phút và 60 lượt/ngày cho mỗi địa chỉ IP. Thiếu hai biến Upstash thì app dùng bộ đếm trong bộ nhớ. Bộ đếm này không chia sẻ giữa các instance serverless, nên trên Vercel hãy cấu hình Upstash.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy local |
| `npm test` | Unit test (Vitest) |
| `npm run typecheck` | Kiểm tra kiểu (`tsc --noEmit`) |
| `npm run lint` | ESLint |
| `npm run build` | Build production |
| `npm run test:rules` | Test Firestore rules trên emulator |
| `npm run emulators` | Chạy Auth (9099) và Firestore (8085) emulator |
| `npm run e2e` | Test đầu cuối (Playwright, Chromium giả lập Pixel 7) |

`test:rules`, `emulators` và `e2e` dùng Firebase emulator, cần **Java 21 trở lên** (`java -version`). Test đầu cuối tự bật emulator, build và chạy app ở cổng 3100 với project `demo-mealmeal`, và chặn lời gọi `/api/analyze` bằng dữ liệu giả, nên không cần API key hay project Firebase thật. Lần đầu chạy cần tải trình duyệt:

```bash
npx playwright install chromium
```

## Cài Firebase

Chủ dự án tự làm trên Firebase console (cần tài khoản Google của mình):

1. Tạo project Firebase, không cần bật Google Analytics.
2. **Authentication → Sign-in method**: bật Google.
3. **Authentication → Settings → Authorized domains**: thêm `mealmeal-app.vercel.app` (và domain tunnel review nếu cần).
4. **Firestore Database**: tạo database ở chế độ production, vùng `asia-southeast1`.
5. Dán nội dung `firestore.rules` vào tab **Rules** rồi **Publish**. Có Firebase CLI thì chạy `firebase deploy --only firestore:rules`.
6. **Project settings → Your apps**: thêm Web app, lấy `apiKey`, `authDomain`, `projectId`, `appId` cho 4 biến `NEXT_PUBLIC_FIREBASE_*`.
7. Đăng nhập qua domain của app (`/__/auth/*` được chuyển tiếp sang `<projectId>.firebaseapp.com`): trong **Google Cloud console → APIs & Services → Credentials → OAuth client** của project, thêm `https://mealmeal-app.vercel.app/__/auth/handler` vào Authorized redirect URIs.

## Deploy lên Vercel

1. Đẩy mã lên GitHub rồi import repo vào Vercel. Không cần đổi cấu hình build.
2. Tạo database Upstash Redis (trong Vercel Marketplace hoặc ở upstash.com). Lấy **REST URL** và **REST token**.
3. Trong **Project → Settings → Environment Variables**, khai báo `OPENAI_API_KEY`, `AI_MODEL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, 4 biến `NEXT_PUBLIC_FIREBASE_*` (`AUTH_DOMAIN` = `mealmeal-app.vercel.app`), và nếu cần thì `OPENAI_BASE_URL`, `AI_JSON_MODE`. Cho trang quản trị thì thêm các biến ở mục "Trang quản trị".
4. Deploy lại để biến mới có hiệu lực.
5. Mở trang trên điện thoại, chụp thử một bữa ăn để kiểm tra.

**Quan trọng:** ai có tài khoản Google cũng đăng nhập và gọi được AI. Giới hạn lượt gọi chỉ hạn chế theo IP. Hãy **đặt hạn mức chi tiêu hằng tháng** (monthly budget/usage limit) trên trang quản trị của nhà cung cấp AI để không bị tính tiền ngoài dự kiến.

## Trang quản trị

`/admin` cho admin xem số tài khoản, người dùng hoạt động, số lượt phân tích, token, chi phí ước tính theo ngày và theo từng người (hôm nay, 7 ngày hoặc 30 ngày, theo giờ Việt Nam). Bấm vào một người để xem 30 ngày gần nhất của họ: calories mỗi ngày so với mục tiêu, và từng bữa ăn (giờ, tên bữa, tên món, gram, kcal từng món), **bất kể** họ có bật "Cho bạn bè xem món ăn" hay không. Admin không thấy ảnh, mô tả hay ghi chú; server đọc lúc admin mở trang và không lưu lại. Không có link trong app: mở bằng địa chỉ trực tiếp. Tài khoản admin vẫn dùng app như người thường. Người không có trong `ADMIN_EMAILS` chỉ thấy "Bạn không có quyền xem trang này."

Cài đặt (chủ dự án tự làm):

1. Firebase console → **Project settings → Service accounts** → **Generate new private key**. Tải file JSON về, **không** để trong thư mục dự án.
2. Mã hóa base64 một dòng: `base64 -w0 <file>.json` (Linux) hoặc `base64 -i <file>.json` (macOS). Đưa kết quả vào `FIREBASE_SERVICE_ACCOUNT_B64` trong `.env.local` và trên Vercel production (Sensitive). Sau đó có thể xóa file JSON.
3. Đặt `ADMIN_EMAILS` (các email Google của chủ dự án) ở `.env.local` và Vercel production.
4. Tra giá model đang dùng ở nhà cung cấp (hoặc proxy), đặt hai biến giá. Có thể để trống và đặt sau.
5. Publish lại `firestore.rules` (có thêm hai khối `usageDaily` và `usageTotals`).
6. Deploy lại để biến mới có hiệu lực.

Số liệu chỉ có từ lúc service account được cấu hình; các lượt phân tích trước đó không được đếm.

**Lượt đọc Firestore:** mỗi lần mở hoặc làm mới trang với N người dùng tốn khoảng `N` (usageTotals) + `N` (đếm bữa ăn) + số cặp (người, ngày) có dùng trong khoảng (tối đa `30 × N`). Với 100 người và khoảng 30 ngày: tối đa khoảng 3.200 lượt. Gói free có 50.000 lượt mỗi ngày, đủ dùng.

## Bạn bè

Trang `/friends` (nút "Bạn bè" trên trang chủ): đặt tên hiển thị để có mã kết bạn, gửi mã hoặc link `/friends?code=…` cho người khác, hoặc nhập mã của họ. Kết bạn là hai chiều; hủy kết bạn thì cả hai không còn thấy nhau. Mỗi người tối đa 50 bạn, thêm bạn tối đa 10 lần/phút và 30 lần/ngày.

Công tắc "Cho bạn bè xem món ăn" (mặc định tắt) trên `/friends`: khi bật, bạn bè mở một ngày trong trang chi tiết sẽ thấy giờ ăn, tên bữa, tên món, gram và kcal từng món (không có ảnh, mô tả, ghi chú). Server dựng phần này từ bữa ăn lúc trả API, không lưu thêm gì ngoài công tắc trong `social/{uid}`. Tính năng này không đổi `firestore.rules`, phát hành không cần deploy rules.

Cài đặt (chủ dự án tự làm), dùng chung service account của trang quản trị (`FIREBASE_SERVICE_ACCOUNT_B64`), không có biến môi trường mới:

1. **Trước khi deploy Vercel**, publish `firestore.rules` mới (chặn `social`, `friendCodes`, `friendAttempts` từ app): `firebase deploy --only firestore:rules`, hoặc dán vào tab **Rules** rồi **Publish**.
2. Deploy lại Vercel.

## Số liệu dinh dưỡng

Model vẫn nhận diện món và ước lượng gram. Với món có trong bảng `src/data/foods.json` (khoảng 180 món cơ bản: cơm, thịt, cá, trứng, rau, trái cây, dầu ăn…), model trả thêm `food_id` và server tính lại kcal, carbs, protein, fat, chất xơ bằng số trong bảng × gram / 100. Món không có trong bảng (phở, bún bò, bánh mì…) vẫn dùng số model ước tính. Server bỏ qua `food_id` nếu mật độ calo model đưa ra lệch quá xa bảng (chọn nhầm dòng). Trang quản trị hiện tỉ lệ "Món khớp bảng dinh dưỡng".

Cập nhật bảng:

1. Tìm mã USDA: `node scripts/foods/search.mjs "rice white cooked"` (chỉ lấy dòng SR Legacy).
2. Thêm hoặc sửa dòng trong `scripts/foods/catalog.csv` (`id,name,fdc_id,usda_description`).
3. `npm run foods:build`. Mặc định dùng `DEMO_KEY` (30 lượt/giờ); có thể đặt `FDC_API_KEY=… npm run foods:build` với key miễn phí từ api.data.gov. Key này chỉ dùng trên máy chạy script, **không** đưa vào `.env.local`, Vercel hay commit.
4. Kiểm tra diff của `src/data/foods.json`, chạy `npm test`, commit cả hai file. Không sửa tay `foods.json`.

Nguồn: U.S. Department of Agriculture, Agricultural Research Service. FoodData Central. fdc.nal.usda.gov. (SR Legacy, CC0.)

## Thêm vào màn hình chính

- **iPhone (Safari):** nút Chia sẻ → "Thêm vào MH chính".
- **Android (Chrome):** menu ⋮ → "Thêm vào màn hình chính" hoặc "Cài đặt ứng dụng".

## Tài liệu

- Thiết kế: `docs/superpowers/specs/2026-11-17-mealmeal-design.md`
- Kế hoạch triển khai: `docs/superpowers/plans/2026-11-17-mealmeal-v1.md`
- Kết quả nghiệm thu: `docs/superpowers/acceptance-report.md`
- Đăng nhập và đồng bộ: `docs/superpowers/specs/2026-11-17-mealmeal-sync-design.md`, `docs/superpowers/plans/2026-11-17-mealmeal-sync.md`
- Trang quản trị: `docs/superpowers/specs/2026-11-18-mealmeal-admin-design.md`, `docs/superpowers/plans/2026-11-18-mealmeal-admin.md`
- Bạn bè: `docs/superpowers/specs/2026-12-09-mealmeal-friends-design.md`, `docs/superpowers/plans/2026-12-09-mealmeal-friends.md`
- Chia sẻ món ăn với bạn bè: `docs/superpowers/specs/2026-12-10-mealmeal-friend-meals-design.md`, `docs/superpowers/plans/2026-12-10-mealmeal-friend-meals.md`
- Admin xem món ăn: `docs/superpowers/specs/2026-12-10-mealmeal-admin-meals-design.md`, `docs/superpowers/plans/2026-12-10-mealmeal-admin-meals.md`
- Tra bảng dinh dưỡng: `docs/superpowers/specs/2026-12-11-mealmeal-nutrition-db-design.md`, `docs/superpowers/plans/2026-12-11-mealmeal-nutrition-db.md`
