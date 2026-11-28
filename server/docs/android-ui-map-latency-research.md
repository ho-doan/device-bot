# Giảm độ trễ đọc cây UI Map trên Android

**Đề xuất.** Dùng helper instrumentation theo phiên làm hướng tăng tốc cây
native. Giữ ADB để định tuyến theo serial, vận chuyển và phát input. Với
fixture Flutter đã bật bridge, có thể thử nguồn widget tree theo tùy chọn
riêng. Giữ `uiautomator dump --compressed` làm fallback tương thích. Đo cả
tốc độ lẫn độ phủ selector trước khi chọn mặc định.

Lượt thử helper trên Orbit Android đã đạt **17/17 trong 4 phút 57 giây**.
Mốc đo trước với ADB dump là **31 phút 49 giây**. Xem
[kết quả quét end-to-end](#kết-quả-quét-end-to-end-với-helper).

Backend đã tích hợp helper theo serial ở chế độ opt-in.
Backend tích hợp đạt **17/17 trong 5 phút 03 giây** trên cùng AVD.
Dùng `DEVICE_BOT_ANDROID_UI_HELPER=1` trên Android API 34 trở lên.
[Cách bật và vòng đời helper](../README.md#android-ui-tree-helper),
[kiểm tra sau tích hợp](#kiểm-tra-sau-tích-hợp-vào-driver)

## Đường chạy hiện tại của Device Bot

- `AndroidRobot::list_elements` khóa theo serial rồi gọi ADB ba lần. Lần
  đầu ghi XML bằng `shell uiautomator dump --compressed`, lần hai lấy XML
  qua `exec-out cat`, lần ba xóa tệp. Khóa dùng chung giữa các clone driver
  để QC Live và replay trên cùng thiết bị không tranh `UiAutomation`.
  Truy vấn tối đa 450 node của crawler được áp dụng trên host sau khi driver
  đọc và parse cả cây. [Driver Android](../crates/robot-android/src/adapter.rs#L676),
  [Truy vấn phần tử](../crates/robot-core/src/robot.rs#L417),
  [Quan sát UI Map](../crates/mcp-server/src/tools/ui_map/crawl/observation.rs#L15)
- Với Android có scope app, mỗi `observe()` kiểm tra package foreground
  bằng `dumpsys activity activities` rồi mới đọc cây. Sau action, kể cả khi
  YAML đã chờ và chụp ảnh, crawler cần ít nhất hai snapshot có cùng chữ ký
  và viewport tương thích, cách nhau ít nhất 140 ms. Sau cuộn, nó đọc lại vị
  trí viewport. Crawler đã tái dùng quan sát khi action trước xác nhận vẫn
  ở cùng màn. Flow runner vẫn kiểm tra scope và tìm selector từ cây mới
  trước khi phát input. [Foreground Android](../crates/robot-android/src/adapter.rs#L492),
  [Ổn định sau action](../crates/mcp-server/src/tools/ui_map/crawl/observation.rs#L215),
  [Khôi phục nhánh](../crates/mcp-server/src/tools/ui_map/crawl/navigation.rs#L167),
  [Dò viewport](../crates/mcp-server/src/tools/ui_map/crawl/reveal.rs#L9)
- `timing.json` đo các lần đọc ở crawler qua `native_tree` và
  `flutter_tree`. Các lần đọc bên trong action YAML thuộc `execute_action`
  hoặc `restore_branch` và chưa có số đếm riêng ở driver. Lớp `ScopedMcp`
  cũng kiểm tra scope trước khi chuyển tiếp tool call, bên ngoài bộ đếm
  foreground của `Engine::context`. Các pha lồng nhau nên không cộng
  thời gian của chúng để suy ra tổng. [Điểm đo crawler](../crates/mcp-server/src/tools/ui_map/crawl/observation.rs#L14),
  [Điểm kiểm scope trong flow](../crates/mcp-server/src/tools/ui_map/replay.rs#L162),
  [Hướng dẫn UI Map](ui-map.md#exploration-behavior-and-limits)

## Mốc quét Orbit

- Lượt baseline có độ phủ **17/17** trên `Small_Phone` mất **31 phút 49
  giây** tới control thứ 17. Map
  `65e1e62f-c7f4-41ef-8829-4f4ed193de0d` có 47 action report. Harness
  đóng backend khi map đang dừng, nên thiếu `timing.json` cuối lượt.
  Dùng mốc này để đối chiếu thời gian tới đủ độ phủ. [Bàn giao Orbit](../../docs/ui-map-mobile-handoff.md#kết-quả-chạy-lại-ngày-28-11-2026)
- Map Android `097fbc9d-9d4e-41ee-87fb-2e4c41a6e73e` có số đo pha nhưng
  dừng ở **6/17**. Trong tổng 602,9 s có 117 lần `ui_tree` cộng dồn
  408,8 s, trung bình 3,49 s và tối đa 12,24 s. Có 163 lượt
  `foreground_check` cộng dồn 44,0 s và 7 lượt `restore_branch` cộng dồn
  121,4 s. Đây là dữ liệu chẩn đoán của một lượt dừng sớm; dùng để xác định
  chỗ cần đo sâu. Bằng chứng ở
  `~/.device-bot-dev/reports/ui-maps/097fbc9d-9d4e-41ee-87fb-2e4c41a6e73e/`.

## Chi phí của một lần dump

- ADB có client dòng lệnh, server nền trên host và `adbd` trên thiết bị. Server quản lý kết nối thiết bị qua nhiều lệnh. Mỗi lệnh vẫn có chi phí khởi chạy client và gửi yêu cầu, còn thời gian lệnh shell bao gồm cả việc nó thực thi trên thiết bị. [Android Debug Bridge](https://developer.android.com/tools/adb#howadbworks), [ADB man page](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/docs/user/adb.1.md)
- Script AOSP chạy `uiautomator` qua `app_process`. Mỗi lần `dump` tạo và kết nối `UiAutomation`, gọi `waitForIdle(1000, 10000)`, lấy root cửa sổ đang hoạt động rồi ngắt kết nối. Tham số đầu là khoảng lặng 1 giây của luồng sự kiện accessibility. Tham số sau là giới hạn chờ 10 giây, khi hết hạn lệnh báo lỗi. Gộp các lệnh shell vẫn giữ nguyên bước chờ này. [Script AOSP](https://android.googlesource.com/platform/frameworks/base/+/3bba35111e844fbc906255e2dead386a96520ae4/cmds/uiautomator/cmds/uiautomator/uiautomator), [DumpCommand](https://android.googlesource.com/platform/frameworks/base/+/2940697c9c7d6edecc9ce1d14d9945d92139bf4e/cmds/uiautomator/cmds/uiautomator/src/com/android/commands/uiautomator/DumpCommand.java#81), [UiAutomation.waitForIdle](https://developer.android.com/reference/android/app/UiAutomation#waitForIdle(long,%20long))
- Từ root, dumper duyệt node, tạo XML và ghi ra tệp. Log `AccessibilityNodeInfoDumper` với nhãn `Fetch time` đo phần này, sau khi đã có root. Thời gian này tách được khỏi chờ idle, lấy root, đọc tệp qua ADB và parse trên host. Tùy chọn `--compressed` giảm cây bằng cách bỏ cờ `FLAG_INCLUDE_NOT_IMPORTANT_VIEWS`, nên có thể thay đổi node và đường dẫn selector. So sánh độ phủ trước khi đổi mặc định. [AccessibilityNodeInfoDumper](https://android.googlesource.com/platform/frameworks/base/+/31fd8b3fa1eef849a4d5cfb6072d50606e3ba799/cmds/uiautomator/library/core-src/com/android/uiautomator/core/AccessibilityNodeInfoDumper.java#86), [UiAutomationShellWrapper](https://android.googlesource.com/platform/frameworks/base/+/9ef07ad2b63edd4094bd8f15ccf861c7b014b2b0/cmds/uiautomator/library/testrunner-src/com/android/uiautomator/core/UiAutomationShellWrapper.java)

## Các phương án

| Phương án | Phần chi phí có thể giảm | Điều kiện |
| --- | --- | --- |
| Bỏ lượt đọc dư và gộp `dump`, đọc tệp, cleanup | Giảm số lần trả chi phí dump và chi phí ADB của fallback | Chỉ tái dùng snapshot trong cùng trạng thái đã xác nhận. Sau input hoặc đổi cửa sổ, lấy snapshot mới. [ADB man page](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/docs/user/adb.1.md#shell) |
| Flutter bridge sẵn có | Bỏ lần dựng cây accessibility và XML khi chỉ cần widget tree của app | App phải tích hợp và bật bridge. Bridge đọc sau `endOfFrame` có timeout, trả JSON qua loopback có token. Cần nguồn native cho cửa sổ hệ thống và app ngoài fixture. [Flutter bridge trong Device Bot](../../packages/device_bot_flutter/lib/src/bridge.dart#L105), [Flutter về cây accessibility](https://docs.flutter.dev/ui/accessibility/assistive-technologies) |
| APK instrumentation chạy theo phiên | Dùng lại tiến trình và kết nối `UiAutomation`. Cho phép thay chờ idle toàn cục bằng tiêu chí ổn định có deadline và trả payload trực tiếp. | Có thể đọc app đã cài và app hệ thống qua API kiểm thử cross-app. Appium UiAutomator2 xác nhận mô hình server trên thiết bị qua instrumentation. Tốc độ và độ đầy đủ của snapshot Device Bot cần đo riêng. [Android Instrumentation](https://developer.android.com/reference/android/app/Instrumentation#getUiAutomation(int)), [Appium UiAutomator2 Server](https://github.com/appium/appium-uiautomator2-server#starting-server) |
| Appium UiAutomator2 | Dùng page source làm đối chứng cho mô hình server chạy dài | Cần server Appium, APK phụ trợ và phiên riêng. Page source gọi reset cache, thao tác này vẫn có thể đợi idle. Đo cả mặc định 10 giây và `waitForIdleTimeout=0`. [Appium Source](https://github.com/appium/appium-uiautomator2-server/blob/master/app/src/main/java/io/appium/uiautomator2/handler/Source.java), [Reset cache](https://github.com/appium/appium-uiautomator2-server/blob/master/app/src/main/java/io/appium/uiautomator2/utils/AXWindowHelpers.java), [Settings Appium](https://appium.github.io/appium-uiautomator2-driver/latest/reference/settings/#waitforidletimeout) |
| OpenATX `uiautomator2` | Đối chứng khác cho server chạy dài có thể bỏ đợi idle | Dùng JAR qua `app_process` và JSON-RPC. Có chế độ `root_in_active=True` tương ứng phạm vi cửa sổ của dump hiện tại. Khi cây rỗng, client có thể đợi một giây rồi thử lại, cần tính các lần thử vào p95. [Khởi động server](https://github.com/openatx/uiautomator2/blob/master/uiautomator2/core.py), [Cấu hình idle](https://github.com/openatx/android-uiautomator-server-jar/blob/master/app/src/main/java/com/wetest/uia2/stub/AutomatorServiceImpl.java#L107-L119), [Client dump](https://github.com/openatx/uiautomator2/blob/master/uiautomator2/__init__.py) |
| `AccessibilityService` chạy thường trực | Có thể nhận sự kiện UI và đọc cây từ service | Android yêu cầu người dùng bật service trong Settings và khai báo `canRetrieveWindowContent`. Tác động quyền và vòng đời rộng hơn một phiên kiểm thử. Phù hợp để cân nhắc nếu có yêu cầu triển khai trên thiết bị quản lý mà không dùng instrumentation. [AccessibilityService lifecycle](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService#lifecycle), [Cấu hình quyền đọc cửa sổ](https://developer.android.com/reference/android/accessibilityservice/AccessibilityServiceInfo#FLAG_RETRIEVE_INTERACTIVE_WINDOWS) |

Với app có mã nguồn, Espresso hoặc Compose Testing cho phép đồng bộ ngay trong app. Với WebView đã bật debug, Chrome DevTools cho phép đọc DOM của WebView. Mỗi API bao phủ một loại UI riêng. Một helper chạy `app_process` qua API ẩn có chi phí tương thích Android và OEM, vì vậy ưu tiên instrumentation với API công khai cho đường lâu dài. [Android Behavior UI Tests](https://developer.android.com/training/testing/ui-tests/behavior), [Debug WebView](https://developer.android.com/develop/ui/views/layout/webapps/debug-chrome-devtools), [Hạn chế API ngoài SDK](https://developer.android.com/guide/app-compatibility/restrictions-non-sdk-interfaces)

## Gộp lệnh ở fallback

Ưu tiên đo và kiểm tương thích cho `adb shell -T` với tệp riêng cho từng
request. Chuyển dòng thông báo của dumper ra khỏi stdout chứa XML, kiểm tra
tệp có nội dung và xác thực tài liệu XML đầy đủ trước khi dùng. AOSP có thể
báo timeout hoặc root rỗng ra stderr rồi trả về bình thường, vì vậy exit code
một mình chưa xác nhận dump thành công. Cleanup phải chạy cả khi bước đọc
lỗi. Với shell v2, `shell -T` dùng được stderr và mã thoát từ thiết bị.
Giữ đường ba lệnh nếu thiết bị thiếu shell v2 hoặc không chạy được tổ hợp
lệnh đã kiểm thử. [ADB shell services](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/docs/dev/services.md),
[AOSP DumpCommand](https://android.googlesource.com/platform/frameworks/base/+/2940697c9c7d6edecc9ce1d14d9945d92139bf4e/cmds/uiautomator/cmds/uiautomator/src/com/android/commands/uiautomator/DumpCommand.java#93)

Trên AVD thử nghiệm, `exec-out uiautomator dump --compressed /dev/stdout`
trả XML nối liền dòng xác nhận. `shell -T` với cùng đích `/dev/stdout` chỉ
trả dòng xác nhận trên stdout. Đường `exec-out` gộp stderr vào luồng byte
và thiếu mã thoát của lệnh trên thiết bị. Muốn dùng làm fallback phải phân
khung payload và xử lý riêng trường hợp dữ liệu lỗi hoặc thiếu. Dòng xác nhận
của AOSP chỉ dùng để tách mẫu trong benchmark này. [ADB exec-out](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/client/commandline.cpp#1818),
[ADB shell protocol](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/daemon/shell_service.cpp#17)

## Thử nghiệm helper instrumentation

1. Dùng `UiAutomation.getRootInActiveWindow()` để đọc nhanh cửa sổ hoạt
   động và giữ tập trường của Device Bot. API này có từ API 18. Đọc cửa sổ
   tương tác cần cờ `FLAG_RETRIEVE_INTERACTIVE_WINDOWS` và API 21. Qua
   `getWindowsOnAllDisplays()` cần API 30. Modal có thể che cửa sổ phía
   dưới khỏi danh sách cửa sổ tương tác. Giữ package, window ID và display ID
   để xác minh đích khi dùng thêm cửa sổ. Vẫn kiểm package foreground trước
   action, vì active accessibility root có thể thuộc dialog hoặc IME.
   [UiAutomation](https://developer.android.com/reference/android/app/UiAutomation),
   [Cờ truy xuất cửa sổ](https://developer.android.com/reference/android/accessibilityservice/AccessibilityServiceInfo#FLAG_RETRIEVE_INTERACTIVE_WINDOWS)
2. Đọc ngay khi chỉ cần quan sát. Sau input, chờ selector hoặc viewport
   ổn định trong giới hạn thời gian. Hai snapshot giống nhau vẫn có thể
   đến trước dữ liệu tải chậm. Cần giữ điều kiện chờ của YAML và phân biệt
   timeout với snapshot đã ổn định. AndroidX UI Automator 2.4 có API
   kiểm tra ổn định với tùy chọn tắt so ảnh. `UiDevice.dumpWindowHierarchy()`
   vẫn đi qua `waitForIdle()`; gọi trực tiếp `UiAutomation` cho phép
   đo riêng đường không chờ idle. `clearCache()` là API công khai từ 34,
   đo cả có và không xóa cache trước khi chọn chính sách.
   [AndroidX UI Automator](https://developer.android.com/jetpack/androidx/releases/test-uiautomator#2.4.0),
   [AndroidX UiDevice](https://github.com/androidx/androidx/blob/androidx-main/test/uiautomator/uiautomator/src/main/java/androidx/test/uiautomator/UiDevice.java#L1385-L1395),
   [StableResult](https://developer.android.com/reference/kotlin/androidx/test/uiautomator/StableResult),
   [UiAutomation.clearCache](https://developer.android.com/reference/android/app/UiAutomation#clearCache())
3. Khởi động theo serial và theo phiên. Chuyển tiếp socket loopback qua ADB, xác thực theo phiên và chỉ cung cấp yêu cầu để đọc snapshot trong thử nghiệm. Tiếp tục kiểm tra app, cửa sổ và display đích trước khi phát input qua driver hiện có. AOSP chỉ cho đăng ký một `UiAutomation` sử dụng accessibility tại một thời điểm. Giải phóng helper do Device Bot sở hữu trước khi chạy fallback, xử lý xung đột với instrumentation bên ngoài và gỡ forward khi phiên kết thúc. `FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES` từ API 24 cho phép duy trì các dịch vụ đang chạy như TalkBack. [ADB forwarding](https://android.googlesource.com/platform/packages/modules/adb/+/refs/heads/main/docs/user/adb.1.md#networking), [AOSP UiAutomationManager](https://android.googlesource.com/platform/frameworks/base/+/aml_sdk_331812000/services/accessibility/java/com/android/server/accessibility/UiAutomationManager.java), [UiAutomation flags](https://developer.android.com/reference/android/app/UiAutomation#FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)

## Cách đo để quyết định

### Đọc lặp trên cùng một màn Orbit

Ngày 28-11-2026 trên Mac ARM64, ADB 35.0.1, AVD `Small_Phone`
(`emulator-5554`, API 34, build `UE1A.230829.036.A1`, 720 × 1280).
Orbit `com.example.flutter_app` ở foreground. Hai block ADB có 20 mẫu
mỗi đường, trộn thứ tự trong mỗi vòng và bỏ hai vòng warm-up mỗi block.
Ba phiên helper chạy tuần tự. Mỗi phiên đọc lần đầu rồi xen kẽ chế độ
đọc trực tiếp và xóa cache. Flutter bridge dùng cổng ADB forward sẵn có
và mở một kết nối cho mỗi request như client Rust. Số đo tính từ host
đến khi nhận xong payload, hoặc đến khi cleanup xong cho fallback.
p95 lấy theo hạng `ceil(0,95 × n)`.

| Đường đo | p50 (ms) | p95 (ms) | Lỗi / mẫu |
| --- | ---: | ---: | ---: |
| `adb shell true` | 26,2 | 35,1 | 0/40 |
| `dumpsys activity activities` và kiểm foreground Orbit | 42,2 | 70,7 | 0/40 |
| Dump ba lệnh như driver hiện tại | 2.195 | 2.382 | 0/40 |
| Dump, đọc tệp, cleanup cùng một `shell -T` | 2.168 | 2.312 | 0/40 |
| Dump thẳng ra `/dev/stdout` qua `exec-out` | 2.133 | 2.330 | 0/40 |
| Instrumentation đã chạy, đọc trực tiếp | 6,2 | 17,2 | 0/80 |
| Instrumentation đã chạy, xóa cache trước mỗi lần lấy root | 17,2 | 41,4 | 0/80 |
| Flutter bridge, widget tree | 19,1 | 33,5 | 0/40 |

- Ở đường ba lệnh, p50 của dump là 2.124 ms, đọc tệp 33,4 ms và
  cleanup 32,5 ms. Gộp lệnh giảm khoảng 26 ms (1,2%) ở p50. Xuất thẳng
  giảm khoảng 62 ms (2,8%) ở p50. Vì lần dump vẫn phải khởi tạo
  `UiAutomation` và chờ idle, đổi cách vận chuyển chỉ giảm một phần nhỏ
  trong phép đo này.
- APK tự làm đích instrumentation và đọc cây của Orbit đang ở foreground
  qua API công khai. Snapshot giữ active root, cùng cờ nén và XML như
  fallback, bỏ chờ idle cố định. Ba phiên đo trên Orbit mất 478–1.315 ms từ lúc gọi
  `am instrument` đến handshake, sau bước cài APK và tạo forward. Lần
  đọc đầu tiên mất 74–146 ms, đo riêng. Trong mẫu đã chạy, p50 lấy root
  và duyệt cây cộng serialize lần lượt là 1,4 và 3,2 ms khi dùng cache,
  1,6 và 14,2 ms khi xóa cache.
- Tất cả snapshot helper của màn tĩnh khớp cây fallback lấy ngay trước
  phiên trên cấu trúc, đường dẫn node, package, selector, trường trạng
  thái và bounds được so sánh. Hai nguồn cùng có 19 node, XML 6.587 byte.
  Flutter bridge có 16 widget và phản hồi JSON 3.442 byte. Nguồn Flutter
  chỉ xuất node được bridge nhận diện trong app. Trước khi dùng cho
  Android UI Map cần kiểm các vai trò scroll, selector trong YAML và
  phần tử hệ thống. [Cây Flutter](../../packages/device_bot_flutter/lib/src/widget_tree.dart#L22),
  [Dò viewport Android](../crates/mcp-server/src/tools/ui_map/viewport.rs#L142)
- Trace cũ trên cùng serial khi UI Map đang quét cho thấy p50/p95 của
  `adb shell true` là 75,8/222,5 ms và foreground là 133,7/675,0 ms
  (20 mẫu mỗi loại). Nên đo foreground và lock wait lại dưới tải sau khi
  đổi nguồn cây. Trace cũ ở
  `~/.device-bot-dev/reports/diagnostics/orbit-mobile-route-priority-20261128-101651/android-adb-transport.json`.

### Độ mới của cây sau input

Trên cùng AVD, APK thử nghiệm mở một Activity Android native. Mỗi lần
tap qua ADB cập nhật nhãn `loading N`, rồi lên lịch đổi thành `ready N`
sau 500 ms. Số `N` tăng theo lần tap để nhận ra cây của thao tác trước.
Host kiểm foreground và lấy bounds của đúng nút từ snapshot trước khi
bấm. Sau tap, host đọc liên tiếp, nghỉ 25 ms giữa các request, đến khi
thấy đúng `ready N` hoặc hết 2 giây.

Cả 12/12 lượt đọc trực tiếp và 12/12 lượt xóa cache đều thấy lần lượt
`loading N` và `ready N`. Từ lúc host gửi lệnh tap đến khi quan sát
được `ready N` là 610–880 ms ở chế độ đọc trực tiếp và 626–735 ms ở
chế độ xóa cache. Khoảng này bao gồm ADB input, bộ hẹn giờ trong app và
thời gian đọc. Một nhãn tạm như `loading N` có thể ổn định qua nhiều
snapshot. Với đoạn flow biết trạng thái đích, nên đợi selector đích.
Cần đo trực tiếp độ mới khi đổi cửa sổ, mở IME hoặc dialog, và khi chạy
trên thiết bị thật.

### Kết quả quét end-to-end với helper

Trên `Small_Phone` API 34, chạy một backend debug riêng và trỏ
`ANDROID_ADB_PATH` tới script thử nghiệm. Script chuyển các yêu cầu
đọc cây sang helper instrumentation chạy theo phiên, xóa cache trước
mỗi lần lấy root và trả XML cho parser hiện tại. Các lệnh input,
foreground, ảnh và relaunch đi qua ADB. Lượt quét dùng Orbit với
`allButtons: true`, scope app, dữ liệu nhập mẫu và bridge đóng IME như
lượt đã đạt 17/17. APK thử nghiệm và forward tạm đã được gỡ sau lượt chạy.

| Lượt quét | Map | Độ phủ | Thời gian tới 17/17 | Action khi đạt |
| --- | --- | ---: | ---: | ---: |
| ADB dump, mốc trước đó | `65e1e62f-c7f4-41ef-8829-4f4ed193de0d` | 17/17 | 31 phút 49 giây | 47 |
| Helper instrumentation | `23d296d4-9fc4-4cfa-8db2-393536da1edb` | 17/17 | 4 phút 57 giây | 18 |

Thời gian tới 17/17 giảm khoảng 84% so với mốc đã lưu. Lượt ADB trước
dùng backend từ `50ddccd`. Lượt helper dùng binary debug tại checkout
`61bbe47`, có số action và thứ tự khám phá khác. Hai lượt cho thấy mức
cải thiện quan sát được trên fixture này. Cần cùng binary và cùng thứ tự
thao tác để định lượng riêng mức giảm do đổi nguồn đọc cây. [Mốc quét
Orbit](../../docs/ui-map-mobile-handoff.md#kết-quả-chạy-lại-ngày-28-11-2026)

- Script chấm xác nhận 17 control từ các action report. Task 3 đã có
  `tap_element` pass với `task-3-checkbox` ở `actions/s11-c4/report.json`.
  Sign out đã pass với `sign-out-button` ở `actions/s9-c4/report.json`.
  Ảnh Sign out xác nhận Orbit trở lại màn đăng nhập. Một số lần khôi phục
  viewport vẫn thất bại. Crawler đã đi nhánh khác và đạt đủ độ phủ.
- Host nhận 336 snapshot qua helper với p50/p95 **20,9/122,9 ms** trong
  lượt quét. `timing.json` lưu thời gian tới lúc dừng là 313,7 s. Có 297
  lượt `ui_tree` ở crawler cộng dồn 69,9 s, 400 lượt
  `foreground_check` cộng dồn 65,8 s, và 19 lượt `restore_branch` cộng
  dồn 109,9 s. Các pha lồng nhau. Có thể dùng các bộ đếm này để tìm
  phần chi phí kế tiếp sau khi đưa nguồn cây mới vào driver.

Bằng chứng nằm ở
`~/.device-bot-dev/reports/diagnostics/orbit-android-helper-ab-20261128.5DpjTh/`.
`summary.json` ghi số đo và action report theo thứ tự thực thi.
`helper-100/coverage.json` và `helper-100/gate.json` ghi kết quả chấm.
Lượt này chạy helper qua script thử nghiệm bên ngoài driver.

### Kiểm tra sau tích hợp vào driver

`robot-android` dùng APK nhúng và kết nối helper theo serial. Trên Orbit,
18 node trả về khớp các trường so sánh giữa hai nguồn. Trong phép smoke
test, một lượt MCP đọc qua ADB dump mất 4,23 s, lượt đầu có cài APK mất
3,37 s và lượt đọc khi helper đã khởi động mất 201 ms. Lệnh kiểm
capability báo phần tử khả dụng mà không khởi động helper. Khi dừng tiến trình helper giữa phiên,
cây lấy qua ADB dump vẫn khớp. Đóng backend giải phóng tiến trình helper
và chỉ gỡ forward thuộc phiên thử nghiệm.

Map `ec355ca8-c200-44cb-b6cf-a8125d4a8666` đạt **17/17 sau 302,646 s**
(5 phút 03 giây) với backend tích hợp, ADB thật cùng AVD `Small_Phone`
API 34 và cờ opt-in. Lượt này chạy 17 action và dừng sau khi đạt đủ độ
phủ. Task 3 pass ở `actions/s8-c7/report.json` và Sign out pass ở
`actions/s9-c4/report.json`. `timing.json` ghi 320,4 s tới lúc dừng và
319 lượt `ui_tree` cộng dồn 57,8 s. Backend giữ kết nối helper suốt
lượt quét này. Một số lần khôi phục viewport vẫn được ghi là thất bại.

Lượt tích hợp đầu tiên cho thấy bốn lần đọc nhanh có thể hết trước khi
Orbit vẽ lại màn sau relaunch. Android UI Map hiện chờ chữ ký đã biết
trong cửa sổ xác minh hiện có. Ca hồi quy cho app trả sáu cây rỗng sau
relaunch xác nhận crawler vẫn khôi phục được nhánh hợp lệ.
[Kiểm tra màn sau relaunch](../crates/mcp-server/src/tools/ui_map/crawl/observation.rs#L286)

Bằng chứng nằm ở
`~/.device-bot-dev/reports/diagnostics/orbit-android-helper-integrated-20261128.WYfK4z/`.
`smoke.json` ghi kiểm tra driver, `stock-100/coverage.json` ghi chấm đủ
17 control và `stock-100/gate.json` ghi thời gian tới mốc độ phủ.
[Driver Android](../crates/robot-android/src/ui_tree.rs)

### Tiêu chí mở rộng và so sánh

1. Đếm theo mục đích đọc cây ở entry, settle, viewport, restore và
   selector của flow. Ở driver, ghi lock wait, thời gian lấy cây, parse,
   số byte, node và kết quả. Đo thêm foreground. Chỉ bỏ các lần đọc dư
   khi có thể chứng minh vẫn cùng trạng thái, đặc biệt sau nhánh
   restore hoặc vòng dò viewport. Giữ kiểm đích và cây mới để resolve
   selector ngay trước input.
2. Đo đối chứng trên cùng binary với một tập thao tác cố định. Chạy
   Orbit trên cùng AVD, cấu hình và dữ liệu mẫu.
   Ghi thời gian tới **17/17**, thời gian kết thúc để có `timing.json`,
   số lần đọc trên mỗi action, p50/p95 và lỗi theo nguồn. Kiểm lại Task 3
   và Sign out, cùng các ca cuộn, nhập, IME, dialog, chuyển trang và dữ
   liệu đến chậm. Xác minh trên ít nhất một thiết bị thật được dự kiến hỗ
   trợ trước khi đổi mặc định. [Cách chấm Orbit](../../docs/ui-map-mobile-handoff.md#cách-chấm-và-mở-lại-bằng-chứng)

Mẫu JSONL, script đo và nguồn APK thử nghiệm nằm ở
`~/.device-bot-dev/reports/diagnostics/android-ui-map-latency-20261128.l173tA/`.
`baseline.py` đo ba đường ADB, `build-probe.sh` dựng APK, `bench-probe.py`
đo helper, `bench-bridge.py` đo bridge và `summary.json` chứa thống kê.
Có thể chạy lại với `python3 baseline.py 20 1228`,
`sh build-probe.sh`, `python3 bench-probe.py 40` và
`python3 bench-probe.py 24 --dynamic`. Dùng fixture Orbit ở foreground
và tránh chạy đồng thời một client khác đang giữ `UiAutomation` trên
cùng thiết bị. Phép đo bridge dùng token từ cấu hình build cục bộ của
fixture hiện tại và forward sẵn có. Các mẫu này đo từng lần đọc. Số đo
toàn lượt ở phần kết quả quét end-to-end.
