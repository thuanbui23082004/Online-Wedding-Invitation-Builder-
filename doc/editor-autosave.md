# Tự động lưu trong trình thiết kế

## Triển khai

Cập nhật backend trước frontend. Backend mới vẫn nhận các yêu cầu POST lưu toàn bộ từ phiên bản cũ. Frontend mới dùng PATCH nên sẽ báo lỗi lưu nếu kết nối với backend cũ. Không cần thay đổi schema PostgreSQL. Nên đóng phiên editor cũ sau khi lưu xong để tránh hai phiên cùng sửa một thiệp.

## Cách lưu

- Sau 4 giây không chỉnh sửa hoặc sau 30 giây chỉnh sửa liên tục, editor gửi các thay đổi chưa được xác nhận. Chọn phần tử, bật lưới hay thay đổi mức thu phóng không kích hoạt lưu.
- Kéo một phần tử chỉ cập nhật vị trí hiển thị trong lúc kéo. Khi thả chuột hoặc ngón tay, editor ghi vị trí cuối thành một bước hoàn tác. Nếu quay về đúng giá trị cũ trước lần lưu, editor bỏ qua yêu cầu rỗng.
- Khi máy chủ từ chối dữ liệu quá lớn (HTTP 413), editor giữ cảnh báo chưa lưu và dừng tự gửi lại cùng dữ liệu. Hãy hoàn tác hoặc giảm kích thước ảnh rồi lưu lại.
- Thiệp dùng `PATCH /cards/:id/canvas`. Mẫu dùng `PATCH /admin/templates/:id/canvas`. Mỗi lần lưu thành công trả về `{"saved":true}`.
- `blocks` chứa các phần tử được thêm hoặc sửa. Phần tử mới có UUID và `create: true`. Với phần tử đã có, chỉ gửi các thuộc tính đã đổi. `unset` xóa các khóa trong nội dung. `removed` chỉ định chính xác các UUID cần xóa.
- PostgreSQL cập nhật phần tử và cài đặt trong cùng giao dịch. Cài đặt xuất bản như mô tả và ảnh chia sẻ được giữ lại khi chỉnh sửa bố cục.
- Mỗi lần chỉ có một yêu cầu lưu đang chạy cho bản thiết kế mở. Nếu mất phản hồi, editor có thể gửi lại cùng bản thay đổi trước khi gửi các chỉnh sửa tiếp theo. Khi mạng trở lại, editor thử lưu dữ liệu đang giữ trong bộ nhớ. Chờ trạng thái **Đã lưu** trước khi đóng tab. Trình duyệt có thể hủy yêu cầu khi đóng.
- Ảnh tải mới qua thư viện được lưu bằng URL. Các thiệp cũ vẫn có thể chứa ảnh Base64. Khi mở thiệp, nhân bản hoặc khôi phục phần tử chứa ảnh nhúng, dữ liệu vẫn có thể lớn. Có thể thay ảnh nhúng bằng ảnh tải lên từ thư viện để giảm dung lượng.
- Tự động lưu không chụp canvas. Để làm mới ảnh thu nhỏ, mở trang nội dung chính rồi bấm **Lưu ngay** hoặc **Xuất bản**. Ảnh thu nhỏ chỉ lấy phần đầu thiệp, có thể khác kiểu chữ nếu phông tùy chỉnh chưa được nhúng.

## Thao tác trên thiệp

- Bấm vào vùng trống của thiệp hoặc nhấn **Esc** để bỏ chọn. Khi đang kéo, xoay hoặc đổi kích thước, **Esc** hủy thao tác đó. Trên điện thoại, vuốt phần tử chưa chọn để cuộn, chạm chọn trước khi kéo, rồi dùng **Sửa chữ** để nhập văn bản.
- Khi đã chọn phần tử, dùng phím mũi tên để dịch 1 px hoặc giữ **Shift** để dịch 10 px. **Ctrl+C** và **Ctrl+V** sao chép rồi dán trong phiên chỉnh sửa hiện tại. **Ctrl+D** nhân bản ngay. Trên macOS, dùng **Command** thay cho **Ctrl**.
- Khi nhập tọa độ, kích thước hay chiều cao thiệp, bấm **Enter** hoặc rời khỏi ô để áp dụng. Nhấn **Esc** để giữ giá trị cũ.
- Thanh trang chuyển giữa **Mở đầu** và **Thiệp chính**. Nhãn **Mở đầu (ẩn)** cho biết trang bìa đã tắt đối với khách xem thiệp.
- Nút **Vừa màn hình** căn theo chiều rộng vùng làm việc. Thiệp dài vẫn cuộn theo chiều dọc.

## Tạo thiệp và phản hồi của khách

- Khi tạo thiệp từ mẫu hoặc nhân bản, giao diện dùng `summary=1` để chỉ nhận mã thiệp. PostgreSQL sao chép các phần tử trực tiếp. Trình thiết kế tải nội dung thiệp khi mở.
- Khách gửi lời chúc và xác nhận tham dự trong cùng giao dịch qua `POST /rsvps/public/:cardId/response`. Gửi lại cùng nội dung khi còn mở biểu mẫu sẽ dùng lại mã lần gửi. Tải lại trang hoặc thay đổi câu trả lời sẽ tạo mã mới.
- Thống kê cộng số người theo từng phản hồi. Nếu một khách xác nhận tham dự cả hai bên thì mỗi bên tính một suất. Phản hồi không phân bên được cộng vào tổng. Lượt xem không thay đổi ngày chỉnh sửa thiệp.

## Kiểm tra sau triển khai

1. Mở Network trong trình duyệt, lọc theo `canvas`. Sửa nội dung một ô chữ và ngừng thao tác 4 giây. Kiểm tra yêu cầu PATCH chỉ chứa ô chữ đó và các cài đặt mặc định còn thiếu nếu có.
2. Kéo một ảnh đã lưu. Kiểm tra yêu cầu chỉ thay tọa độ, không chứa chuỗi ảnh hoặc yêu cầu tải ảnh thu nhỏ.
3. Xóa phần tử, chờ lưu, hoàn tác rồi tải lại sau khi lưu xong. Kiểm tra phần tử đã khôi phục và thông tin chia sẻ vẫn còn.
4. Chạy `npm run test:editor` trong `wedding-frontend`. Trong `wedding-backend`, chạy `npm test -- --runInBand`. Để chạy kiểm thử tích hợp, dùng PostgreSQL riêng đã áp dụng schema Prisma, trỏ cả `DATABASE_URL` và `CANVAS_TEST_DATABASE_URL` vào cơ sở dữ liệu thử, rồi chạy `npm run test:e2e -- --runInBand`. Nhóm kiểm thử ghi canvas được bỏ qua khi thiếu `CANVAS_TEST_DATABASE_URL`.
