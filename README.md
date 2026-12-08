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
