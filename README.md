# 9Router self-host trên Render

Đóng gói **image Docker chính thức** của [9Router](https://github.com/decolua/9router) (MIT) để chạy trên Render. Repo chỉ chứa cấu hình deploy, không build lại mã nguồn.

- Web service: `nine-router`, gói **Free**
- Cổng: `10000`
- Dữ liệu SQLite: `/app/data`
- Blueprint: [`render.yaml`](render.yaml)

Repo này tách ra từ dự án chat (GAY-GPT) để có thể deploy độc lập. Website chat chỉ cần biết URL của service này.

## 1. Deploy bằng Blueprint

1. Push repo này lên GitHub.
2. Vào [Render Dashboard](https://dashboard.render.com) → **New → Blueprint**.
3. Chọn repo vừa push → Render đọc `render.yaml` và hiện service `nine-router`.
4. Nhập `INITIAL_PASSWORD` (mật khẩu đăng nhập dashboard 9Router lần đầu). Các biến `JWT_SECRET`, `API_KEY_SECRET`, `MACHINE_ID_SALT` được Render tự sinh.
5. Bấm **Apply** và chờ service **Live**.
6. Mở `https://<tên-service>.onrender.com/dashboard`.

Service Free ngủ sau ~15 phút không có traffic; request đầu tiên đánh thức có thể mất khoảng 1 phút.

### Biến môi trường

| Biến | Giá trị | Ghi chú |
| --- | --- | --- |
| `PORT` | `10000` | Render route vào cổng này |
| `HOSTNAME` | `0.0.0.0` | |
| `DATA_DIR` | `/app/data` | Nơi chứa SQLite; phải khớp chỗ mount đĩa |
| `NODE_ENV` | `production` | |
| `INITIAL_PASSWORD` | tự nhập | Mật khẩu dashboard lần đầu |
| `JWT_SECRET` | Render tự sinh | |
| `API_KEY_SECRET` | Render tự sinh | |
| `MACHINE_ID_SALT` | Render tự sinh | |
| `AUTH_COOKIE_SECURE` | `true` | HTTPS only |
| `REQUIRE_API_KEY` | `true` | Bắt buộc Bearer key cho `/v1/*` |
| `BACKUP_GIST_ID` | tùy chọn | ID của Secret Gist dùng để tự động lưu/khôi phục `/app/data` |
| `BACKUP_GITHUB_TOKEN` | tùy chọn | GitHub PAT (quyền `gist`) để đọc/ghi Gist backup |

## 2. Cấu hình 9Router lần đầu

1. Đăng nhập dashboard bằng `INITIAL_PASSWORD`.
2. **Providers** → kết nối ít nhất một provider (Kiro, OpenCode Free, hoặc provider có API key).
3. **API Keys** → tạo key cho website chat.
4. Ghi lại tên model/combo, hoặc kiểm tra:
   ```bash
   curl https://<tên-service>.onrender.com/v1/models \
     -H "Authorization: Bearer <key>"
   ```

### Antigravity: Google tự chuyển về `localhost`

Antigravity dùng OAuth **loopback**: 9Router luôn sinh `redirect_uri = http://localhost:<cổng>/callback`, và OAuth client Google của Antigravity chỉ chấp nhận địa chỉ loopback. Vì vậy khi dashboard chạy trên Render, chọn tài khoản Google xong trình duyệt sẽ nhảy tới `http://localhost:443/callback?code=...` và báo không truy cập được — **đây là hành vi đúng thiết kế**, không phải lỗi cấu hình, và không thể đổi callback sang domain `onrender.com`.

Modal Connect có sẵn chế độ dán URL cho trường hợp remote:

1. **Providers** → **Antigravity** → **Connect**.
2. Mở URL ở ô "Step 1" (9Router tự mở tab mới).
3. Chọn tài khoản Google → trình duyệt chuyển tới `http://localhost:443/callback?code=...&state=...` và báo "không thể kết nối".
4. Copy **nguyên URL trên thanh địa chỉ** của tab đó, không sửa gì.
5. Quay lại tab dashboard, dán vào ô "Step 2" → **Connect**.

Mã uỷ quyền của Google chỉ dùng được một lần và hết hạn sau vài phút; nếu báo `invalid_grant` thì làm lại từ bước 1.

## 3. Gói Free không giữ dữ liệu

Render Free dùng **filesystem tạm**. Provider, API key và model của 9Router đều lưu trong SQLite tại `/app/data`, nên sẽ **mất sạch** khi:

- service redeploy (mỗi lần push code),
- service bị restart (kể cả OOM),
- service bị spin-down sau ~15 phút không có request.

### Giữ service thức (miễn phí)

Repo đã tích hợp sẵn workflow [`.github/workflows/keep-alive.yml`](.github/workflows/keep-alive.yml) tự động ping `/dashboard` mỗi 5 phút để Render không spin-down sau 15 phút:

1. Trên GitHub repo này, vào **Settings → Secrets and variables → Actions → Variables**.
2. Bấm **New repository variable**, đặt tên `RENDER_SERVICE_URL`, giá trị là `https://<tên-service>.onrender.com`.
3. Vào tab **Actions** → chọn **Keep Render Service Alive** → **Run workflow** để kiểm tra.

> Lưu ý: GitHub Actions miễn phí không giới hạn cho repo **Public**. Nếu repo ở chế độ **Private**, gói Free của GitHub chỉ có 2.000 phút/tháng, nên dùng **cron-job.org** hoặc **UptimeRobot** bên dưới thay thế.

Dùng dịch vụ ping ngoài (khuyến nghị nếu repo Private): Render Free có 750 giờ/tháng, một tháng chỉ ~730 giờ nên vẫn trong hạn mức.

**cron-job.org:** đăng ký → **Create cronjob** → URL `https://<tên-service>.onrender.com/dashboard`, schedule every 10 minutes, bật job, bật email cảnh báo khi chạy lỗi. Job chạy trên server của cron-job.org nên tắt máy tính không ảnh hưởng.

**UptimeRobot:** HTTP(s) monitor, interval 5 minutes, bật email alert.

Keep-alive chỉ chặn spin-down; redeploy/restart/OOM vẫn reset filesystem tạm.

### Tự động lưu & khôi phục dữ liệu (GitHub Gist — miễn phí)

Để **API key và provider không bị mất/đổi** ngay cả khi Render spin-down sau 15 phút, restart hoặc redeploy:

1. Tạo một **Secret Gist** tại [gist.github.com](https://gist.github.com) (tên file bất kỳ, ví dụ `placeholder.txt`, nội dung bất kỳ) và copy **Gist ID** trên URL (chuỗi hex cuối URL).
2. Tạo **Personal Access Token (classic)** tại GitHub → **Settings → Developer settings → Personal access tokens → Tokens (classic)** chỉ tick quyền **`gist`**.
3. Trên Render Dashboard → service `nine-router` → **Environment**, thêm 2 biến:
   - `BACKUP_GIST_ID` = Gist ID vừa tạo
   - `BACKUP_GITHUB_TOKEN` = Token vừa tạo
4. Service sẽ tự động:
   - **Khôi phục** `/app/data` từ Gist khi vừa khởi động (nếu thư mục rỗng).
   - **Sao lưu** `/app/data` lên Gist định kỳ mỗi 5 phút và ngay trước khi container tắt (`SIGTERM`).

### Sao lưu dữ liệu

Vào **Profile → Database → Export** sau khi cấu hình xong, lưu file về máy. Khi bị reset, **Import** lại rồi kiểm tra key còn dùng được không.

### Dữ liệu bền vững (trả phí)

Nâng service lên gói **Starter** và thêm block `disk` vào `render.yaml`:

```yaml
    disk:
      name: nine-router-data
      mountPath: /app/data
      sizeGB: 1
```

## 4. Nối website chat vào

Trong Vercel → Project → Settings → Environment Variables:

| Biến | Giá trị |
| --- | --- |
| `NINE_ROUTER_BASE_URL` | `https://<tên-service>.onrender.com/v1` |
| `NINE_ROUTER_API_KEY` | key tạo ở mục 2 |
| `NINE_ROUTER_MODEL` | model/combo, ví dụ `ag/gemini-3.8-flash-low` |

Sau đó **Redeploy** project trên Vercel.

## 5. Chạy thử local (nếu có Docker)

```bash
docker compose up -d
```

Mở http://localhost:20128/dashboard. Dữ liệu nằm trong `data/` (đã gitignore) và **không mất** khi chạy local — lựa chọn ổn định hơn nếu máy thường xuyên bật.

## 6. Cách khác: tạo Web Service thủ công

1. Render → **New → Web Service** → chọn repo này.
2. Language: **Docker**; **Root Directory**: để trống (repo đã ở gốc).
3. Thêm biến môi trường như trong `render.yaml` (đặc biệt `DATA_DIR=/app/data`, `INITIAL_PASSWORD`, `REQUIRE_API_KEY=true`).
4. Chọn gói **Free**, không thêm disk.
5. Deploy.

## 7. Xử lý sự cố

| Hiện tượng | Nguyên nhân thường gặp |
| --- | --- |
| Chat nhận `401` | API key đã mất do service reset, hoặc key trên Vercel không khớp. Tạo key mới + cập nhật Vercel + Redeploy. |
| Chat `502`, request đầu chậm ~1 phút | Service đang cold start sau spin-down. Bật keep-alive. |
| Wake lên mất provider/key | Filesystem tạm bị reset. Import lại DB hoặc cấu hình lại, rồi bật keep-alive. |
| OAuth Antigravity báo `invalid_grant` | Mã cũ/hết hạn hoặc dùng lại. Làm lại từ bước Step 1. |
| Service restart liên tục | RAM 512 MB của gói Free có thể không đủ; nâng gói. |
| Không gọi được `/v1/*` | Thiếu header `Authorization: Bearer <key>` khi `REQUIRE_API_KEY=true`. |

## Giới hạn khác của gói Free

- **Cold start:** ngủ ~15 phút; request đầu có thể mất 30–60 giây, dễ vượt `maxDuration = 60` của backend Vercel → người dùng thấy "Kết nối bị ngắt".
- **RAM 512 MB:** 9Router là app Next.js, có thể sát ngưỡng.
- **Không có HTTPS tùy chỉnh:** domain `*.onrender.com` là đủ.
