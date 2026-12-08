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

## Đưa lên mạng (để có link)

**Render** (đơn giản nhất): đẩy code lên GitHub → vào render.com → New → Blueprint → chọn repo. File `render.yaml` đã cấu hình sẵn ổ đĩa lưu dữ liệu; Render sẽ hỏi mật khẩu admin (`ADMIN_PASS`). Gói có ổ đĩa tốn khoảng 7 USD/tháng; gói miễn phí vẫn chạy được nhưng **dữ liệu bị mất mỗi khi máy chủ khởi động lại**.

**Docker** (VPS, Railway, Fly.io…): `docker build -t binh-chon . && docker run -p 3000:3000 -v binhchon:/data -e ADMIN_PASS=... binh-chon`
