# Thực nghiệm cho báo cáo đồ án

Thư mục này chứa mã kiểm thử và số liệu thực nghiệm dùng trong Chương 4 và Chương 5 của báo cáo. Mọi con số trong báo cáo lấy từ các tệp `results/*.json` do chính các chương trình dưới đây sinh ra.

## Cấu trúc

- `service-worker-tests/harness.js`: nạp nguyên văn `module/hakiextendsion/service_worker.js` vào ngữ cảnh `vm` của Node với đối tượng `chrome` (hoặc `browser`) giả có `tabs`, `windows`, `webNavigation`, `runtime.connectNative` ghi lại `postMessage`.
- `service-worker-tests/run-tests.js`: 57 ca kiểm thử logic service worker. Kết quả: `results/service-worker-tests.json`.
- `native-host-tests/`: dự án .NET 8 (`NativeHostTests.csproj`) chạy `HakinetBrowserNativeHost.exe` như hộp đen qua stdin/stdout theo giao thức Native Messaging, kèm máy chủ pipe giả `NamedPipeServer<IpcMessage>` trên `hkn-agent-ipc-name`. Chế độ `tests` cho 28 ca chức năng (`results/native-host-tests.json`), chế độ `perf` đo độ trễ, khởi động nguội và bộ nhớ (`results/native-host-perf.json`).
- `run-all.ps1`: dựng, chạy toàn bộ và dọn `bin/`, `obj/`.

## Tái lập

Yêu cầu: Node 20+ và .NET SDK 8+ (có runtime 8.0), Windows. Từ thư mục này:

```
powershell -File run-all.ps1
```

Hoặc từng phần: `node service-worker-tests/run-tests.js`; `dotnet build <host csproj> -c Release -o <dir>`, `dotnet build native-host-tests/NativeHostTests.csproj -c Release -o <dir2>`, rồi `dotnet <dir2>/NativeHostTests.dll <dir>/HakinetBrowserNativeHost.exe results [tests|perf|all]`.

Thống kê mã nguồn (D) tái lập bằng `git ls-files`, ví dụ `git ls-files '*.cs' | xargs wc -l` và `git ls-files '*.js' | xargs wc -l` (loại các tệp dưới `tmp/`).

## Giới hạn

Máy chủ pipe là bản giả phản hồi tức thời, không phải `agent-svc` thật, nên độ trễ đo được là độ trễ của tầng native host và pipe cục bộ, không phải độ trễ đầu cuối của hệ thống Hakinet. Việc kiểm thử service worker dùng API trình duyệt giả, không chạy trong trình duyệt thật, nên không kiểm chứng việc Chrome khởi chạy host theo manifest của Native Messaging.
