# Web bình chọn

- **Thành viên**: vào `/`, nhập Họ tên + MSV rồi bình chọn (không cần đăng nhập). Mỗi MSV chỉ được bình chọn 1 lần cho mỗi cuộc bình chọn.
- **Admin**: vào `/admin.html` và đăng nhập để tạo/sửa/đóng/mở/ẩn/xoá cuộc bình chọn, xem ai đã chọn gì, xoá phiếu, xuất CSV (mở được bằng Excel).

## Chạy

```bash
npm install
ADMIN_USER=admin ADMIN_PASS='mat-khau-cua-ban' npm start
```

Mở http://localhost:3000. Nếu không đặt biến môi trường, tài khoản mặc định là `admin` / `admin123`.

Dữ liệu được lưu trong `data.json` (tự tạo). Có thể đổi cổng bằng biến `PORT`.

## Đưa lên mạng miễn phí (Render free + Supabase)

Gói free của Render xoá file khi máy chủ khởi động lại, nên dữ liệu được lưu ở Supabase (cũng miễn phí).

1. **Supabase**: tạo project tại supabase.com → **SQL Editor** → dán nội dung `supabase.sql` → **Run**.
   Lấy **Project URL** và **Secret key** (hoặc `service_role` key) trong **Project Settings → API Keys / Data API**.
2. **Render**: render.com → **New → Blueprint** → chọn repo này → nhập `ADMIN_PASS`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` → **Apply**.

Gói free của Render "ngủ" sau ~15 phút không có ai truy cập; lượt mở đầu tiên sau đó mất khoảng 1 phút để khởi động lại, dữ liệu vẫn còn.

Không đặt `SUPABASE_URL`/`SUPABASE_SERVICE_KEY` thì web lưu vào file `data.json` (đổi thư mục bằng `DATA_DIR`).

**Docker** (VPS…): `docker build -t binh-chon . && docker run -p 3000:3000 -v binhchon:/data -e ADMIN_PASS=... binh-chon`
