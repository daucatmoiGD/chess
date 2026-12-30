# ChessMango

Free, offline-first chess: Stockfish 19 analysis, bot, coach, openings and puzzles. Static site, no backend, no account.

Coach: play a game with live commentary after every move, or review a finished game.

- Tải engine đầy đủ về máy (tùy chọn): `node scripts/fetch-engine.mjs`
- Chạy thử trên máy: `node scripts/serve.mjs` rồi mở http://localhost:8788 (cần Node 18+). Không mở trực tiếp bằng file `index.html`.
- Chạy test: `npm test`
- Sau khi sửa bất kỳ file nào của app: `node scripts/build-sw.mjs` (để người dùng nhận bản mới).

## Deploy miễn phí lên Cloudflare Pages

Chỉ cần tài khoản GitHub và Cloudflare (gói Free).

### 1. Tạo repository trên GitHub
1. Đăng nhập github.com → nút **+** → **New repository**.
2. Tên: `chessmango`. Chọn **Public** (engine Stockfish theo giấy phép GPL-3.0, để công khai mã nguồn là cách đơn giản nhất để tuân thủ).
3. Không tick thêm README → **Create repository**.

### 2. Tải mã nguồn lên
Giải nén `chessmango.zip`. `index.html` phải nằm ở **gốc** repository (tải *nội dung bên trong* thư mục `chessmango`, không tải cả thư mục).

Engine đầy đủ (~99 MB) **không** nằm trong zip; Cloudflare tự tải nó từ npm khi build (bước 4).

**Cách A – bằng trình duyệt (dễ nhất, nên dùng Chrome/Edge):**
1. Ở trang repo mới, bấm **uploading an existing file**.
2. Mở thư mục `chessmango`, chọn mọi thứ bên trong, kéo thả vào → **Commit changes**.

**Cách B – bằng dòng lệnh:**
```bash
cd chessmango
git init -b main
git add .
git commit -m "ChessMango 1.0"
git remote add origin https://github.com/TEN_CUA_BAN/chessmango.git
git push -u origin main
```

Kiểm tra: `index.html` và `_headers` nằm ở gốc repo.

### 3. Kết nối Cloudflare Pages
1. Đăng ký/đăng nhập dash.cloudflare.com.
2. Vào **Workers & Pages** → **Create application**.
3. Ở cuối trang, bấm liên kết chuyển sang **Pages** (**Get started**) → **Import an existing Git repository**.
4. Chọn **GitHub**, cấp quyền, chọn repo `chessmango` → **Begin setup**.

### 4. Cấu hình
| Mục | Giá trị |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Build command | `node scripts/fetch-engine.mjs` |
| Build output directory | `/` |
| Root directory | *(để trống)* |

Bấm **Save and Deploy**. Vài phút sau bạn có địa chỉ `https://<tên-dự-án>.pages.dev`.

Cloudflare hiện khuyên dự án mới dùng Workers, nhưng Pages vẫn hoạt động và đúng với cấu trúc này.

**Không muốn dùng GitHub?** Cần Node 18+: chạy `node scripts/fetch-engine.mjs` trên máy, rồi ở bước 3 chọn **Drag and drop / Upload assets** và kéo thư mục `chessmango` vào. Nhược điểm: mỗi lần cập nhật phải upload lại, và không chuyển sang kết nối Git được.

### 5. Kiểm tra sau khi deploy
1. Mở trang → **Settings → Engine**: phải thấy `multithreading ✓`. Nếu ✗, kiểm tra file `_headers` đã được tải lên gốc.
2. Bấm **Test engine** → hiện dấu ✓ cùng depth và nodes/s.
3. **Settings → Offline & performance → Download full engine** (~95 MB, chỉ tải một lần, nên dùng Wi-Fi) → Test engine lại, tên phải có “full NNUE”.
4. Tải lại trang một lần, tắt mạng, tải lại: app vẫn chạy.
5. Cài như app: biểu tượng cài đặt trên thanh địa chỉ (Chrome/Edge), hoặc **Share → Add to Home Screen** (iPhone).

### Cập nhật về sau
Sửa code → `node scripts/build-sw.mjs` → commit và push. Cloudflare tự deploy; người dùng thấy nút **Update**.

## Licenses
ChessMango is distributed under GPL-3.0 (it ships Stockfish): see `licenses/`. chess.js BSD-2-Clause; Cburnett pieces CC BY-SA 3.0 / GPL; Nunito font SIL OFL; opening data CC0 (lichess-org/chess-openings).
