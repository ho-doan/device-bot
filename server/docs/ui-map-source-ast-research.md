# Kết hợp AST của app với UI Map

**Đề xuất.** Dùng AST để ưu tiên những đường đi và control cần xác minh.
Cho `WorkQueue` dùng gợi ý theo build, rồi dùng chính chuỗi thao tác
và kiểm tra runtime của UI Map để xác nhận từng bước. Với Orbit trên iOS,
thử hướng dẫn tìm control ngoài viewport trước vì đây là pha tốn thời gian
nhất trong lượt quét mới.

## Mốc iOS Simulator sau tối ưu

Bridge Simulator giữ `GET /next` đang chờ tối đa hai giây và đánh thức
request ngay khi có lệnh. Trước đó, khi queue trống, runner nghỉ 400 ms
rồi mới hỏi lại. Lượt A/B dùng iPhone 16 Pro Simulator, iOS 18.4, cùng
màn Orbit và cùng XCTest runner. Mỗi cấu hình có 16 mẫu thành công.
[Bridge XCTest](../crates/robot-ios-support/src/xctest_agent.rs),
[Khởi tạo bridge Simulator](../crates/mcp-server/src/bootstrap.rs#L58),
[Vòng poll của runner](../crates/robot-ios-sim/xctest-runner/RunnerTests/SimulatorXCTestHostAgent.swift#L19)

| Thao tác MCP | p50 cũ | p50 mới | p95 cũ | p95 mới |
| --- | ---: | ---: | ---: | ---: |
| Kiểm tra foreground qua runner | 409 ms | 232 ms | 837 ms | 297 ms |
| Đọc cây UI | 1.047 ms | 823 ms | 1.495 ms | 1.025 ms |

Hai cấu hình trả cùng 16 phần tử trên màn đã đo. Sau khi khởi động lại
Simulator vì XCTest runner bị ngắt ở lần thử đầu, lượt
`073ea230-dfb8-43d4-b69a-0f3b04cb59e8` đạt **17/17 trong 6 phút 47 giây**.
Map đã lưu bằng chứng cho Task 3 và Sign out. Harness dừng sau khi đạt
17/17 và ghi tổng thời gian 7 phút 34 giây. Mốc lịch sử đạt 17/17 là
35 phút 04 giây. Hai lượt dùng phiên bản backend và thứ tự khám phá khác
nhau. A/B từng thao tác ở trên định lượng riêng thay đổi của bridge.

Bằng chứng ở
`~/.device-bot-dev/reports/diagnostics/orbit-ios-sim-latency-20261128.B9q3wX/`.
`baseline/summary.json` và `optimized/summary.json` chứa số đo MCP.
`orbit/gate.json` và `orbit/coverage.json` ghi thời gian và bằng chứng 17/17.

## AST đọc được gì từ Orbit

Thử nghiệm cục bộ bằng Dart Analyzer 13.0.0 đọc `examples/flutter_app/lib`
và trích 37 mục gồm khai báo route, lệnh điều hướng và identifier. AST
tìm được năm path viết trực tiếp `/`, `/login`, `/forgot-password`,
`/home` và `/account`, cùng `demo-button` và `sign-out-button`. Probe
giữ lại biểu thức điều hướng và ID động để bước phân tích sau xử lý.
Kết quả ở `orbit-ast-facts.json` trong thư mục bằng chứng.
[Dart Analyzer parseString](https://pub.dev/documentation/analyzer/13.0.0/dart_analysis_utilities/parseString.html),
[Khai báo route Orbit](../../examples/flutter_app/lib/main.dart#L32)

- `/home` và `/account` có guard đăng nhập. `demo-button` gọi luồng đăng
  nhập của fixture rồi redirect đưa app tới workspace. Gợi ý cần lưu
  selector mở đường và trạng thái đích cần xác minh. [Guard và redirect](../../examples/flutter_app/lib/main.dart#L35),
  [Demo button](../../examples/flutter_app/lib/screens/auth_screen.dart#L366)
- Task 3 thuộc `/home`. Mã tạo ID bằng nội suy trên danh sách task.
  Có thể suy ra ID với danh sách tĩnh đã biết, hoặc dùng ID chính xác
  từ fixture. Tọa độ và trạng thái hiển thị vẫn lấy ở runtime. Orbit dùng
  `IdentifiedControl` để gắn `Semantics.identifier` lên node của control.
  [Sinh danh sách task](../../examples/flutter_app/lib/screens/workspace_screen.dart#L287),
  [Semantics của Orbit](../../examples/flutter_app/lib/identified_control.dart#L17),
  [Flutter Semantics.identifier](https://api.flutter.dev/flutter/semantics/SemanticsProperties/identifier.html)
- `_navigate(String name)` truyền tên route qua wrapper. Navigation rail
  chọn route từ biểu thức điều kiện. Lần phân tích đầu chỉ đánh dấu các
  đích có thể chứng minh từ literal và call site. Dùng Dart Analyzer
  resolved AST cho alias, wrapper và tham chiếu qua file khi đủ project
  context. Các nhánh theo tài khoản, feature flag hoặc dữ liệu máy chủ
  vẫn cần quan sát trên app đang chạy. [Wrapper điều hướng](../../examples/flutter_app/lib/screens/auth_screen.dart#L75),
  [Chọn tab](../../examples/flutter_app/lib/screens/workspace_screen.dart#L24),
  [AnalysisContextCollection](https://pub.dev/documentation/analyzer/13.0.0/dart_analysis_analysis_context_collection/AnalysisContextCollection-class.html)

## Cách đưa vào UI Map

1. Thử gợi ý viết tay hoặc trích từ YAML Orbit trước. Bắt đầu với hai
   mục tiêu Task 3 và Sign out, có đường đi và selector đối chứng sẵn.
   Thiết kế một định dạng nhỏ gồm app/build, route nguồn, selector thực
   hiện, dấu hiệu của màn đích và nguồn file/dòng. Chạy đối chứng trước
   khi đầu tư bộ trích AST hoàn chỉnh. [Kịch bản task](../../examples/flutter_app/automation_test/it-08.yaml),
   [Orbit sign-out](../../examples/flutter_app/lib/screens/workspace_screen.dart#L408)
2. Đưa gợi ý vào bước chọn công việc của `WorkQueue` cho các control đã
   xác minh trên màn. Queue hiện ưu tiên control chưa chạy và đường
   replay ngắn. Một route gợi ý chỉ dẫn những thao tác tiếp theo. Trước
   mỗi thao tác, vẫn kiểm foreground, màn, selector duy nhất và viewport.
   Giữ giới hạn và quyền thao tác của lượt quét. Khi một gợi ý trượt vì
   guard hoặc dữ liệu thay đổi, dùng khám phá runtime. `add_source_routes`
   hiện ghi dữ liệu sau khi dừng map và phục vụ tra cứu. Muốn tác động tới
   thứ tự chạy, gợi ý cần được đọc từ lúc khởi tạo lượt quét.
   [WorkQueue](../crates/mcp-server/src/tools/ui_map/crawl/queue.rs#L88),
   [Lưu source routes](../crates/mcp-server/src/tools/ui_map/mod.rs#L175)
3. Khi gợi ý đã chứng minh có ích, tạo bộ trích Flutter chạy cục bộ từ
   source của đúng build. Liên kết kết quả với artifact hoặc build ID
   mà fixture đã cài. Giữ khai báo không tìm được caller, ID nội suy chưa
   giải được và các route phụ thuộc guard dưới dạng candidate. Tách dữ
   liệu nhập thử khỏi kết quả AST. Chỉ cộng độ phủ sau khi có action
   report runtime. [Quy trình dùng source hiện có](ui-map.md#give-an-agent-the-target-source-when-it-exists)

Với Task 3, đường đi cần thử là màn đăng nhập → mở demo → xác nhận `/home`
→ tìm `task-3-checkbox` trong viewport. Có thể cuộn theo hướng dựa trên
gợi ý và đọc cây sau từng lần cuộn, dừng khi tìm thấy selector hoặc
viewport đứng yên. Cách này tập trung lượt đọc vào control cần xác minh
và giữ kiểm tra trước khi bấm. [Khám phá viewport](../crates/mcp-server/src/tools/ui_map/crawl/reveal.rs#L103)

## Ước lượng phần tiết kiệm thêm

Ở lượt iOS đã tối ưu, `restore_branch` dùng 58,7 giây qua 21 lượt, và
`viewport_discovery` dùng 248,9 giây qua 12 màn. Có 62 lượt cuộn viewport.
Harness ghi 20 lần thử khi nhận đủ bằng chứng cho 17 control, nên mức tiết
kiệm chủ yếu nằm ở đọc cây, cuộn và replay nhánh.

| Giả thiết cần kiểm bằng A/B | Thời gian có thể giảm theo timing toàn lượt |
| --- | ---: |
| Gợi ý đường đi loại được một nửa thời gian restore nhánh | Khoảng 29 giây |
| Tìm mục tiêu ngoài màn hình giảm 25% thời gian dò viewport | Khoảng 62 giây |

Đây là hai giả thiết dựa trên chi phí đã đo, chưa phải mức tăng tốc của AST.
Các bộ đếm pha có thể lồng nhau, vì vậy tính từng giả thiết riêng. A/B nên
dùng cùng binary, cùng app và cùng 17 mục tiêu. Đo thời gian tới 17/17,
số lần restore/relaunch, cuộn, đọc cây, và số gợi ý trượt. Kiểm Task 3,
Sign out và ít nhất một route có guard hoặc selector không còn khớp.
