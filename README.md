# Gia sư IELTS từ sách

App học IELTS Writing cài được lên iPhone và laptop, dùng được cả khi mất mạng.

- **AI không phụ thuộc gói trả phí:** dán key miễn phí của Gemini, Groq hoặc OpenRouter
  (Gia sư AI → Cài đặt AI). App thử theo thứ tự, dịch vụ đầu hết lượt thì tự chuyển sang dịch vụ sau.
  Key chỉ lưu trên máy, không nằm trong repo hay file đồng bộ.
- **Gia sư AI:** hỏi bài, chấm và sửa câu, đoạn văn; hỏi ngay về hạt kiến thức, phần sách, nhật ký hay bài viết đang mở.
- **Mất mạng:** học bằng bài đã soạn sẵn; việc cần AI được xếp hàng, có mạng là làm.
- **Tự đồng bộ giữa các máy:** qua một kho GitHub riêng tư của người dùng, dữ liệu được mã hoá (AES-GCM) ngay trên máy bằng mật khẩu riêng trước khi gửi lên.
- **Không dùng script bên ngoài:** thư viện đọc PDF, Word được đóng gói sẵn trong `vendor/`.
- **Sao lưu bằng file:** Hồ sơ & sao lưu → Gửi file / Nhận file (giữa các máy, và với bản chạy trong Claude).

Repo chỉ chứa code. Dữ liệu học nằm trên máy của người dùng.
