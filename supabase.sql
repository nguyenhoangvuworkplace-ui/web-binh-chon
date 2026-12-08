-- Chạy 1 lần trong Supabase: SQL Editor → New query → dán vào → Run
create table if not exists app_state (
  id   int primary key,
  data jsonb not null
);
-- Bật RLS và không tạo policy nào: chỉ máy chủ (dùng secret key) mới đọc/ghi được
alter table app_state enable row level security;
