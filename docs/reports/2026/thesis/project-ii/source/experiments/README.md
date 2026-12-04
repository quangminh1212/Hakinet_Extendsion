# Thực nghiệm cho báo cáo đồ án

Thư mục này chứa mã kiểm thử và số liệu thực nghiệm dùng trong Chương 4 và Chương 5 của báo cáo. Mọi con số trong báo cáo lấy từ các tệp `results/*.json` do chính các chương trình dưới đây sinh ra.

## Cấu trúc

- `service-worker-tests/harness.js`: nạp nguyên văn `module/hakiextendsion/service_worker.js` vào ngữ cảnh `vm` của Node với đối tượng `chrome` (hoặc `browser`) giả có `tabs`, `windows`, `webNavigation`, `runtime.connectNative` ghi lại `postMessage`.
- `service-worker-tests/run-tests.js`: 57 ca kiểm thử logic service worker. Kết quả: `results/service-worker-tests.json`.
- `native-host-tests/`: dự án .NET 8 (`NativeHostTests.csproj`) chạy `HakinetBrowserNativeHost.exe` như hộp đen qua stdin/stdout theo giao thức Native Messaging, kèm máy chủ pipe giả `NamedPipeServer<IpcMessage>` trên `hkn-agent-ipc-name`. Chế độ `tests` cho 28 ca chức năng (`results/native-host-tests.json`), chế độ `perf` đo độ trễ, khởi động nguội và bộ nhớ (`results/native-host-perf.json`).
- `service-worker-tests/variants.js`: sinh hai biến thể của `service_worker.js` bằng thay thế chuỗi, không sửa cây mã: `noDedupe` (bỏ khối khử trùng) và `patched` (chỉ ghi nhớ URL sau khi `postMessage` thành công). CLI: `node service-worker-tests/variants.js <thư-mục>`.
- `service-worker-tests/scenarios.js` (E1): 4 kịch bản tab, đếm sự kiện đưa vào so với `postMessage` trên bản gốc và bản `noDedupe`, mỗi cấu hình lặp lại 20 lần để kiểm tra tính xác định. Kết quả: `results/dedupe-ablation.json`.
- E2: `run-tests.js` chạy lại 57 ca trên bản vá đặt ngoài cây mã. Kết quả: `results/service-worker-patched.json`.
- `native-host-tests/PayloadTests.cs` (E3): chế độ `size` (độ trễ khứ hồi theo kích thước `url` từ 100 B đến 1.048.000 B) và `burst` (1000 thông điệp liên tiếp, tuần tự và đẩy liên tiếp, 5 lần chạy). Kết quả: `results/native-host-payload.json`.
- `run-all.ps1`: dựng, chạy toàn bộ và dọn `bin/`, `obj/`.

## Tái lập

Yêu cầu: Node 20+ và .NET SDK 8+ (có runtime 8.0), Windows. Từ thư mục này:

```
powershell -File run-all.ps1
```

Lệnh cho các phép đo bổ sung (E1-E3):

```
node service-worker-tests/scenarios.js                                  # E1
node service-worker-tests/variants.js <dir-tạm>
HAKINET_SW_PATH=<dir-tạm>/service_worker.patched.js HAKINET_RESULTS_OUT=results/service-worker-patched.json node service-worker-tests/run-tests.js   # E2
dotnet <dir2>/NativeHostTests.dll <dir>/HakinetBrowserNativeHost.exe results size    # E3, độ trễ theo kích thước
dotnet <dir2>/NativeHostTests.dll <dir>/HakinetBrowserNativeHost.exe results burst   # E3, thông lượng
```

Biến môi trường `HAKINET_SW_PATH` (nguồn service worker) và `HAKINET_RESULTS_OUT` (tệp kết quả) chỉ dùng cho E2; không đặt thì `run-tests.js` chạy bản gốc.

Hoặc từng phần: `node service-worker-tests/run-tests.js`; `dotnet build <host csproj> -c Release -o <dir>`, `dotnet build native-host-tests/NativeHostTests.csproj -c Release -o <dir2>`, rồi `dotnet <dir2>/NativeHostTests.dll <dir>/HakinetBrowserNativeHost.exe results [tests|perf|size|burst|all]`.

Thống kê mã nguồn (D) tái lập bằng `git ls-files`, ví dụ `git ls-files '*.cs' | xargs wc -l` và `git ls-files '*.js' | xargs wc -l` (loại các tệp dưới `tmp/`).

## Giới hạn

Máy chủ pipe là bản giả phản hồi tức thời, không phải `agent-svc` thật, nên độ trễ đo được là độ trễ của tầng native host và pipe cục bộ, không phải độ trễ đầu cuối của hệ thống Hakinet. Việc kiểm thử service worker dùng API trình duyệt giả, không chạy trong trình duyệt thật, nên không kiểm chứng việc Chrome khởi chạy host theo manifest của Native Messaging.

Giới hạn của các phép đo bổ sung: (E1) chuỗi sự kiện là tổng hợp theo thứ tự các sự kiện của API, không ghi từ trình duyệt thật, và là phép đếm xác định chứ không phải đo thời gian; (E2) bản vá chỉ được kiểm bằng cùng 57 ca, trong đó SW-C05 và SW-C09 được viết để lộ lỗi nên việc chúng đổi sang đạt là kết quả kỳ vọng; (E3) chạy một máy, một lần dựng, máy chủ pipe giả, các giá trị lớn nhất (vài chục đến vài trăm ms) là nhiễu lập lịch/GC của hệ điều hành và không được loại bỏ.

## time-accounting (mô phỏng mô hình tính thời lượng xem tab)

- Mã: `time-accounting/model.js` (kịch bản, chiến lược S1–S5, chỉ số), `run.js` (chạy, phân tích độ nhạy, ghi `results/time-accounting.json`), `make-figures.js` (sinh `figures/gen-5-ta-*.tex`).
- Chạy lại: `node experiments/time-accounting/run.js` rồi `node experiments/time-accounting/make-figures.js` (từ thư mục `source/`, không cần mạng).
- S1 chạy qua `service_worker.js` thật trong harness với đồng hồ giả; S2–S5 là mô hình trên cùng thế giới mô phỏng với tham số nêu rõ trong JSON (nguồn đo hoặc "GIẢ ĐỊNH").
- Giới hạn: đây là mô phỏng, không phải đo trên người dùng thật; chân lý tính theo chính sách "tab ở tiền cảnh và người dùng có mặt".

## observation-channels (đo thật các kênh quan sát thay thế)

- Mã: `observation-channels/run.js` (điều phối; chế độ `env`, `e1`, `e3`, `e4`; trình duyệt `chrome|edge|brave`), `uia.ps1` (đọc thanh địa chỉ qua UI Automation và `GetWindowText`, chỉ tác động lên cửa sổ của PID được truyền vào), `history_poll.py` (thăm dò tệp `History` của Chromium, chỉ đọc, ba cách mở). Kết quả: `results/observation-channels.json`.
- An toàn: dùng hồ sơ trình duyệt tạm, máy chủ `127.0.0.1` do chính script chạy, `example.com`/`example.org`; chỉ đóng tiến trình do script khởi chạy.
- Lưu ý tái lập: `run.js` có hằng `SCRATCH` trỏ tới thư mục tạm của máy tác giả và đường dẫn trình duyệt cài sẵn trên Windows; cần sửa khi chạy ở máy khác. Số đo chỉ đúng với Chrome 149 và Edge 158 trên một máy Windows 11.

## Tập lệnh sinh hình và số liệu

- `make-figures.py`: sinh hình TikZ, đoạn mã trích và thống kê cho Chương 4 từ `results/*.json` và mã nguồn tiện ích. Chạy từ `source/`: `python experiments/make-figures.py`.
- `make-ch5-figures.js`: sinh các đoạn TikZ và bảng của Chương 5 (`figures/gen-5-*.tex`) từ `results/*.json`. Chạy từ `source/`: `node experiments/make-ch5-figures.js`.
- Kết quả bổ sung: `results/filter-compare.json` (so bộ lọc danh sách đen với danh sách trắng giả định), `results/figure-stats.json` (thống kê cho hình).

## research (ghi chép nguồn cho khảo sát)

`source/research/facts-*.json` (không nằm trong `experiments/`) là các tệp ghi sự kiện rút từ nguồn công khai theo nhóm: `facts-pw` (ứng dụng giám sát trẻ trên máy tính), `facts-pm` (di động và nền tảng), `facts-tb` (trình duyệt và DNS), `facts-tt` (theo dõi thời gian dùng), `facts-br` (tiện ích trình duyệt), `facts-ta` (tính thời lượng). Chương 2 và Chương 3 chỉ dùng điều đã ghi ở đây; chỗ nhà cung cấp không nêu kỹ thuật được ghi là "không nêu". Các khóa thư mục không được trích dẫn đã bị loại khỏi `references.bib`.
