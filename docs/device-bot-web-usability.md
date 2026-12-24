# Đề xuất cải thiện trải nghiệm kiểm thử web bằng Device Bot

Ngày ghi nhận 24/12/2026 · Dự án ho-doan/device-bot · Đề xuất để triển khai sau, chưa thay đổi Device Bot.

## Mục tiêu

QA có thể chạy lại một bộ test web bằng một lệnh sau khi cài đặt, biết ngay thao tác nào thất bại và có đủ thông tin để sửa mà không cần đọc nhiều file log. Trong khi chờ triển khai, dùng Playwright cho regression trên DOM HTML và Device Bot cho luồng phối hợp web với thiết bị native.

## Phần khó hơn khi viết và chạy test cho web Node.js

Chỉ xét giao diện HTML DOM của `examples/vite-app` (React/TypeScript, chạy bằng Vite trên Node.js). So sánh YAML hiện tại của Device Bot với Playwright trên cùng giao diện. Không yêu cầu viết SDK TypeScript, không xét Flutter Web hay tự động hóa native.

### Đã gặp khi chạy thật

| Ưu tiên | Việc QA phải xử lý thêm | Kết quả mong muốn |
| --- | --- | --- |
| P0 | Tự biết lúc nào cần bật cuộn. Bước bấm có thể báo thành công dù nút nằm ngoài màn hình. | Bấm được khi cho phép cuộn, hoặc báo nguyên nhân ngay tại bước bấm. |
| P0 | Chuẩn bị server và phiên Chrome, chọn đúng tab, tách lượt chạy vì profile yêu cầu setup riêng. | Chạy bộ test bằng một lệnh, tạo phiên riêng cho mỗi case và phát hiện cấu hình không hợp lệ ngay khi dry-run. |
| P1 | Ghép nhiều file log để biết vì sao bấm xong mà trang không đổi. | Từ một báo cáo, phân biệt sai selector, điểm bấm ngoài màn hình và trang đích chưa xuất hiện. |

### Cần đối chứng bằng YAML trước khi quyết định sửa

Các mục dưới đây là giả thuyết về công sức viết test. Chín case IT mới chạy bằng Playwright trên HTML. Ưu tiên thử khả năng sẵn có của Device Bot, ghi lại bước phải thêm và chỉ đề xuất sửa khi tái hiện được khó khăn.

| Hạng mục | Case tham chiếu | Cách kiểm tra và tiêu chí đạt |
| --- | --- | --- |
| Chờ đúng trạng thái | IT-04, IT-06, IT-07 | Thử các assertion có thời hạn thay cho chờ cố định. Bắt được lúc form bị khóa, lúc mở lại và chỉ nhập khi form reset mới sẵn sàng. |
| Thay nội dung ô đã có dữ liệu | IT-02, IT-04, IT-05 | Thử `fill_field` để sửa email, thay mật khẩu sau lỗi và giữ khoảng trắng. Đối chiếu giá trị sau mỗi lần thay, ghi rõ khi phải thêm `replace_recipe` hoặc `verify_recipe`. |
| Focus và phím tắt | IT-03, IT-06 | Kiểm tra Tab chuyển đúng ô, bật tắt hiển thị vẫn giữ mật khẩu và Enter gửi đúng form. |
| URL và chuyển hướng | IT-07, IT-09 | Đọc URL thực sau từng lần chuyển trang. Kiểm tra `from` qua hủy và hoàn tất reset, đăng xuất và đăng nhập lại. Chỉ thấy tiêu đề đúng chưa chứng minh URL đúng. |
| Selector trùng và assertion DOM | IT-01, IT-08, IT-09 | Phân biệt nút Sign out trong hồ sơ với nút trên thanh điều hướng. Kiểm tra checkbox, giá trị progress, chữ gạch ngang và chỉ một thanh điều hướng ở 799/800 px. |
| Lặp dữ liệu, rẽ nhánh và tái sử dụng | IT-03, IT-05, IT-08 | So sánh recipe, tham số và `if_element` với vòng lặp Playwright. Đếm số chỗ phải sửa khi thêm một mật khẩu sai hoặc một task. Báo rõ lần lặp nào lỗi. |
| Chạy song song và cô lập phiên | Cả 10 case | So sánh chạy tuần tự và ba worker với cùng dữ liệu. Kiểm tra tab, phiên đăng nhập, ảnh và báo cáo không bị dùng lẫn. Ghi riêng giới hạn do fixture và do runner. |

Với mỗi mục, lưu YAML tối thiểu, lệnh chạy, kết quả thực tế, ảnh hoặc log và số bước cấu hình. Đánh dấu rõ trường hợp đã làm được bằng cấu hình hiện có, thiếu hướng dẫn hoặc cần sửa runtime.

## Bằng chứng từ Orbit

Đối chứng trên cùng bản React/Vite, Chromium headless 159.0.8154.6, macOS, cửa sổ 1280 × 720. Playwright chạy smoke và IT-01 đến IT-09 ba lần với ba worker, đạt 30/30 trong 23,6 giây. Device Bot chạy thành công smoke chung 3/3 sau khi bật cuộn. Ảnh workspace của hai công cụ trùng từng byte. Chỉ smoke có đối chứng trực tiếp. Chưa có số liệu để kết luận độ khó chênh nhau bao nhiêu lần hay mức sẵn sàng cho production.

- Báo cáo gốc nằm trong thư mục cục bộ `.codex-runs/orbit-vite-2026-12-24/`. Các số liệu chính được ghi lại ở đây để người đọc có thể đối chiếu khi chạy lại.
- [Bộ Playwright tham chiếu](../examples/vite-app/automation_test/orbit.e2e.ts) và [smoke Device Bot](../examples/vite-app/automation_test/smoke.yaml)
- [Hướng dẫn chạy lại](../examples/vite-app/README.md)

## P0 — Báo lỗi đúng tại bước bấm

**Tái hiện.** Trong bản sao của smoke YAML, bỏ `scroll_into_view: true` ở nút demo. Chạy dry-run rồi chạy thật ở 1280 × 720. Nút nằm ở y=721–773. Runner báo tap thành công nhưng bước kiểm tra workspace chờ khoảng 30 giây rồi lỗi. Lượt lỗi phát sinh 187 yêu cầu MCP. Khi bật cuộn, nút chuyển tới y=522–574 và mỗi lượt thành công dùng 17 yêu cầu.

**Đề xuất.** Trong `robot-chrome`, kiểm tra vị trí bấm nằm trong viewport, phần tử còn hiện, được phép tương tác và không bị che. Khi cấu hình cho phép cuộn, cuộn có giới hạn rồi truy vấn lại trước khi bấm. Đưa cấu hình cuộn vào mẫu web mới và tôn trọng thiết lập của flow hiện hữu. Nếu không thể bấm, trả lỗi ngay tại tap kèm tọa độ, viewport, ảnh và gợi ý phù hợp. Giữ assertion nghiệp vụ sau thao tác.

**Nghiệm thu.** Kiểm tra nút ngoài viewport với cuộn bật và tắt, nút bị che, nút bị vô hiệu hóa và nút có sẵn trên màn hình cao. Không gửi click vào phần tử khác, không báo thành công khi điểm bấm nằm ngoài viewport. Khi cuộn được phép, smoke phải vào đúng workspace.

## P0 — Chạy một lệnh sau khi cài đặt

**Vấn đề.** Hai flow có thể qua dry-run cùng lúc nhưng live từ chối vì từng case cần chuẩn bị fixture riêng. ID tab lấy trước khi chạy có thể không thuộc phiên Chrome mà runner tạo.

**Đề xuất.** Dùng `robot-project` điều phối URL, kiểm tra app sẵn sàng, mở phiên Chrome, chọn trang của phiên hiện tại và dọn tài nguyên. Phân biệt rõ fixture do project quản lý với server do người dùng cung cấp. Với fixture do project quản lý, QA không cần tự mở Chrome hay tra ID qua CDP. Dry-run phát hiện sớm các tổ hợp cấu hình không thể chạy chung. Cập nhật ví dụ Vite và thông báo lỗi setup.

**Nghiệm thu.** Từ môi trường đã cài dependency, chạy một lệnh cho nhiều case độc lập. Kiểm tra đăng nhập không rò sang case sau, chạy lại sau lỗi, hủy giữa chừng, port bị chiếm và server ngoài chưa sẵn sàng. Chỉ đóng tài nguyên do phiên sở hữu.

## P1 — Xem nguyên nhân lỗi ở một nơi

Trong `robot-flow` và `robot-report`, gom timeline, bước YAML, selector đã phân giải, số phần tử khớp, trạng thái, vị trí, ảnh trước và sau, thời gian chờ và lý do dừng. Liên kết đến truy vấn gốc, che dữ liệu nhạy cảm.

**Nghiệm thu.** Tạo ba lỗi có chủ đích gồm hai link Account cùng khớp, nút ngoài viewport và trang đích không xuất hiện sau thao tác hợp lệ. QA phân biệt được cả ba từ báo cáo mà không phải ghép thủ công report.json, query và mcp-calls.jsonl.

## P1 — Dùng Playwright làm chuẩn đối chiếu

1. Lập bảng đối chiếu từng assertion của smoke và IT-01 đến IT-09 trên HTML. Ghi rõ phần chưa hỗ trợ. Tab và Enter trên web không chứng minh hành vi IME native.
2. Chạy cùng app, trình duyệt, viewport, dữ liệu và mức song song. Đề xuất 30 vòng mỗi bộ trên CI, tắt retry, tách thời gian chuẩn bị khỏi thời gian test. Ghi số lượt lỗi, nguyên nhân và tỷ lệ lỗi không ổn định.
3. Cho QA mới chạy cùng bài trên hai công cụ, đảo thứ tự giữa các nhóm. Đo thời gian đến lần chạy thành công đầu tiên, sửa selector và xác định nguyên nhân lỗi.
4. Xem lại kết quả trước khi quyết định mở rộng sang production. Mốc 30 vòng là đề xuất đo thử, chưa phải tiêu chuẩn phát hành đã duyệt.

Khi triển khai, giữ ranh giới sở hữu tài nguyên theo [ADR-0002](adr/0002-project-orchestration-boundary.md) và công khai mọi thay đổi hành vi theo [ADR-0003](adr/0003-explicit-automation-behavior.md).
