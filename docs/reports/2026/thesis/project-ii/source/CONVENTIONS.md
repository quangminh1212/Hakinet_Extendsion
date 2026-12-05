# Quy ước LaTeX cho báo cáo đồ án (XeTeX / Tectonic)

## 1. Cấu trúc tệp
- `main.tex`: khung tài liệu; `\input` lần lượt bìa, phần đầu, 6 chương và tài liệu tham khảo (báo cáo kết thúc ở đó, không có phụ lục).
- `preamble.tex`: toàn bộ gói, font, style TikZ, listings, macro. Mục 1 của tệp chứa thông tin bìa (macro `\LoaiTaiLieu`, `\TenSinhVien`, `\MSSV`, `\GVHD`, `\HocPhan`, `\NoiNam`...). Đổi loại tài liệu chỉ cần sửa `\LoaiTaiLieu`.
- `frontmatter/`: `bia.tex` (bìa + bìa lót), `loi-cam-on.tex`, `tom-tat.tex`, `tu-viet-tat.tex`. Mỗi tệp tự mở đầu bằng `\chuongkhongso{TIÊU ĐỀ}` (tiêu đề không đánh số, có trong mục lục).
- `chapters/chuong-N-*.tex`: mỗi tệp tự chứa `\chapter{TIÊU ĐỀ VIẾT HOA}` và `\label{chap:...}`. Nhãn chương: `chap:intro`, `chap:requirements`, `chap:tech`, `chap:design`, `chap:contrib`, `chap:conclusion`.
- `references.bib`, `figures/` (ảnh store-assets và hình mới), `experiments/` (dữ liệu thực nghiệm).
- `figures/gen-*.tex` và `figures/code/` do `experiments/make-figures.py` và `experiments/make-ch5-figures.js` sinh từ `experiments/results/*.json`; không sửa tay, chạy lại script khi dữ liệu đổi. Danh sách thực nghiệm (E1 khử trùng, E2 bản vá, E3 kích thước/thông lượng, so sánh bộ lọc) nằm trong `experiments/README.md`.
- Không sửa `main.tex`/`preamble.tex` nếu không cần; cần thêm gói hoặc macro thì báo agent khung.

## 2. Build
- Toàn bộ: `bash build.sh` -> `../build/main.pdf`, bản sao `../report.pdf`. Tectonic tự chạy lại TeX và BibTeX đến khi ổn định.
- Một chương: `bash build-chapter.sh chapters/chuong-2-khao-sat.tex ch2` -> `../build/ch2/_t-ch2.pdf`. Có thể chạy song song nhiều job (tên job khác nhau). Tham chiếu sang chương khác hiện `??` là bình thường. Số chương lấy theo tên tệp `chuong-N-`. Có `\cite` thì wrapper tự thêm tài liệu tham khảo. Wrapper `_t-<job>.tex` tự xóa (đặt `KEEP=1` để giữ).
- Xem trang: máy không có `pdftoppm`; dùng `python render-pages.py <pdf> <thư-mục> [đầu] [cuối] [dpi]` (PyMuPDF) rồi mở PNG.
- Cảnh báo `Fontconfig error` và `accessing absolute path` là vô hại. Font Times New Roman, Arial, Consolas được gọi theo tên hệ thống.
- Lưu ý với công cụ shell: ký tự `\\` trong heredoc bash có thể bị rút thành `\`; hãy ghi tệp `.tex` bằng công cụ Write/Edit, không dùng heredoc.

## 3. Văn phong và macro
- `\term{tiếng Việt}{English}` giới thiệu thuật ngữ lần đầu: "dịch vụ nền (*service worker*)". `\en{...}` in nghiêng thuật ngữ tiếng Anh. Viết tắt phải có trong `frontmatter/tu-viet-tat.tex` (dòng `\tv{VIẾT TẮT}{ý nghĩa}`).
- `\code{chrome.tabs.onActivated}` cho mã/đường dẫn ngắn (an toàn với `_`, `#`, `%`; không ngắt dòng). `\codebr{đường/dẫn/dài}` cho chuỗi dài, cho phép ngắt dòng.
- Tên riêng: `\hakinet`, `\agentsvc`, `\npw`, `\nativehost`.
- Tham chiếu có tiền tố: `\Hinh{fig:..}`, `\Bang{tab:..}`, `\Ma{lst:..}`, `\Chuong{chap:..}`, `\Muc{sec:..}`, `\CongThuc{eq:..}`, thuật toán viết `thuật toán~\ref{alg:..}`.
- Số liệu: dùng `\SI{12,5}{ms}`, `\num{12345,6}` (dấu phẩy thập phân, dấu chấm phân nhóm nghìn). Trích dẫn `\cite{khóa}`; chỉ dùng khóa có trong `references.bib`. Tác giả Việt Nam trong `.bib` viết dạng `Họ, Tên đệm Tên`; tên có chữ cần giữ nguyên hoa thường đặt trong `{...}`.
- Nhãn: `chap:<tên>`, `sec:<số chương>-<slug>`, `fig:<số chương>-<slug>`, `tab:<số chương>-<slug>`, `lst:<số chương>-<slug>`, `eq:<số chương>-<slug>`, `alg:<số chương>-<slug>`.
- Mục: `\section`, `\subsection` (đánh số n.m, n.m.k), `\subsubsection` (a, b, c). Liệt kê trong câu bằng (i), (ii), (iii); hạn chế `itemize`.

## 4. Bảng, hình, mã nguồn, công thức
Chú thích bảng đặt TRÊN bảng; hình và mã nguồn: chú thích trên mã nguồn, dưới hình.
Bảng đánh số kẻ khung đầy đủ: đường dọc ở hai mép và giữa mọi cột, `\hline` trên đầu bảng và sau mọi hàng (không dùng `\toprule`/`\midrule`/`\bottomrule`, không dùng `@{}` ở mép). Hàng nhóm dùng `\multicolumn{n}{|l|}{...}`. Cột chữ dài dùng `L{..}` hoặc `>{\raggedright\arraybackslash}p{..}` để không bị giãn chữ.
```latex
\begin{bangbieu}{Chú thích bảng}{tab:2-vidu}
\begin{tabular}{|l|l|l|}
\hline
\textbf{Cột 1} & \textbf{Cột 2} & \textbf{Cột 3}\\\hline
A & \SI{12,5}{ms} & \num{12345,6}\\\hline
\end{tabular}
\end{bangbieu}
```
Bảng rộng: dùng `tabularx`/`p{..}` (rộng chữ 15 cm; tính cả hai lần `\tabcolsep` mỗi cột và các đường kẻ). Bảng dài nhiều trang: `longtable` (xem `chapters/chuong-6-ket-luan.tex`; danh mục viết tắt `frontmatter/tu-viet-tat.tex` cố ý để không khung).
Có thể viết bảng kiểu booktabs rồi chạy `node experiments/grid-table.js <tệp.tex>` (từ `source/`) để chuyển sang kiểu kẻ khung; chạy lại nhiều lần không đổi kết quả. Các tập lệnh sinh `figures/gen-*-table.tex` và `figures/gen-4-cases.tex` đã gọi sẵn hàm này. Bộ chuyển không xử lý bảng lồng trong ô.
Trong `longtable`, hàng tiêu đề nhóm (`\multicolumn{n}{|l|}{\textit{Nhóm ...}}`) kết thúc bằng `\\*\grouprule` thay cho `\\\hline`: `\hline` của longtable cho phép ngắt trang ngay tại nét kẻ, nên hàng nhóm có thể bị bỏ lại cuối trang; `\grouprule` (định nghĩa trong `preamble.tex`) chặn chỗ ngắt đó.
```latex
\hinhanh[width=0.6\textwidth]{screenshot-01-active-tab.png}{Chú thích hình}{fig:4-giaodien}
```
Ảnh có sẵn trong `figures/`: `chrome-store-icon-128.png`, `extension-logo.png`, `hust-logo.png` (logo bìa), `large-promotional-tile.png`, `small-promotional-tile.png`, `screenshot-01-active-tab.png`, `screenshot-02-blocked-domain.png`.
Mã nguồn (ngôn ngữ: `JavaScript`, `CSharp`, `JSON`, `PowerShell`):
```latex
\begin{lstlisting}[language=JavaScript,caption={Chú thích},label=lst:4-vidu]
chrome.tabs.onActivated.addListener(async (info) => { /* ... */ });
\end{lstlisting}
```
**Hạn chế của listings trên XeTeX:** ký tự tiếng Việt có dấu viết trực tiếp trong listing bị đảo thứ tự. Mã nguồn phải thuần ASCII, hoặc bọc đoạn tiếng Việt bằng `(*@ ... @*)` (đã bật `escapeinside`), ví dụ `// (*@Lắng nghe sự kiện@*)` hoặc `"(*@đường ống@*)"`. Không dùng macro khác trong listing.
Công thức: `\begin{equation}\label{eq:3-tong} T=\sum_i (t_i^{end}-t_i^{start}) \end{equation}`.
Thuật toán (algorithm2e, tiếng Việt): `\begin{algorithm}[htbp]\caption{..}\label{alg:4-x} \KwIn{..}\KwOut{..} \ForEach{..}{..}\If{..}{..} \KwRet{..}\; \end{algorithm}`.

## 5. Style TikZ UML (đều đã biên dịch thành công)
Mọi `tikzpicture` tự có cỡ chữ `\small`, giãn dòng đơn, mũi tên Stealth. Đặt trong `figure` rồi `\caption` bên dưới. Style quan hệ: `uml assoc`, `uml dep` (nét đứt, mũi tên), `uml gen` (kế thừa, tam giác rỗng), `uml agg`, `uml comp`, `uml msg`, `uml ret`, `uml flow`; nhãn nhỏ: `lbl`.

**Use case** (actor là `pic`, nhãn là tham số; điểm nối `<tên>-c`; `sysbound={Tên hệ thống}` dùng với `fit`):
```latex
\begin{tikzpicture}
\pic (u) at (0,0) {actor=Phụ huynh};
\node[usecase](a)at(4,0.9){Xem thời gian dùng web};
\node[usecase](b)at(4,-0.9){Chặn tên miền};
\node[sysbound={Hệ thống Hakinet},fit=(a)(b)](s){};
\draw[uml assoc](u-c)--(a);\draw[uml assoc](u-c)--(b);
\end{tikzpicture}
```
**Lớp** (`umlclass` 3 ngăn, `umlclass2` 2 ngăn; ngăn tên căn giữa bằng `\centering..\par`):
```latex
\node[umlclass](c1)at(0,0){\nodepart{one}{\centering\bfseries Tracker\par}\nodepart{two}-tabId: int\\-url: string\nodepart{three}+start(): void};
\node[umlclass2](c2)at(6,0){\nodepart{one}{\centering\bfseries NativePort\par}\nodepart{two}+postMessage(m)};
\draw[uml assoc](c1)--node[lbl,above]{1}(c2);   % uml gen cho kế thừa, uml comp/agg cho hợp thành
```
**Trình tự** (macro: `\seqlife{tên}{x}{nhãn}{độ dài cm}`, `\seqmsg{từ}{đến}{độ sâu cm}{nhãn}`, `\seqret` (nét đứt), `\seqself{lifeline}{độ sâu}{cao}{nhãn}`, `\seqact{lifeline}{y1}{y2}`):
```latex
\begin{tikzpicture}
\seqlife{e}{0}{Extension}{4.6}\seqlife{h}{4}{Native Host}{4.6}\seqlife{s}{8}{agent-svc}{4.6}
\seqact{h}{0.9}{3.0}
\seqmsg{e}{h}{1}{ACTIVE\_TAB}\seqmsg{h}{s}{2.6}{ghi pipe}
\seqret{s}{h}{3.4}{ack}\seqret{h}{e}{3.9}{ok}
\end{tikzpicture}
```
**Hoạt động** (`start`, `act`, `dec`, `fin`, `bar`):
```latex
\begin{tikzpicture}[node distance=0.7cm and 1.2cm]
\node[start](st){};\node[act,right=of st](a1){Nhận sự kiện};\node[dec,right=of a1](d){Hợp lệ?};
\node[act,above right=0.5cm and 1.2cm of d](a2){Gửi tin};\node[fin,right=of a2](fi){};
\draw[uml flow](st)--(a1);\draw[uml flow](a1)--(d);\draw[uml flow](d)|-node[lbl,pos=0.8]{có}(a2);\draw[uml flow](a2)--(fi);
\end{tikzpicture}
```
**Gói** (`umlpkg=Tên`): `\node[umlpkg=extension](p1)at(0,0){\begin{tabular}{c}background\\content\end{tabular}};` rồi `\draw[uml dep](p1)--node[lbl]{«use»}(p2);`.
**Triển khai** (`\umlnode{tên}{x,y}{nhãn}` vẽ khối 3 chiều; `comp` cho thành phần phẳng):
```latex
\umlnode{n1}{0,0}{«device»\\Máy trẻ em}\umlnode{n2}{6,0}{«process»\\agent-svc}
\draw[uml assoc](n1)--node[lbl]{named pipe}(n2);
```

## 6. Giới hạn đã biết
- Không có `pdftoppm`, `biber`, `pdflatex`; dùng `render-pages.py` và BibTeX (IEEEtran).
- Công thức dùng font toán Computer Modern (chữ thường Times); cảnh báo "Font shape ... not available" là vô hại.
- Hyphenation tiếng Anh bật mặc định nên từ tiếng Anh dài có thể bị ngắt dòng bằng dấu gạch nối.

## 7. Quy tắc trình bày đã áp dụng (rà soát cuối)
Nguồn: mẫu đồ án SOICT/HUST (tệp mẫu trong thư mục dự án) cùng quy định chung của trường; chỗ mẫu không nói thì dùng thông lệ thông thường và ghi rõ dưới đây.
- Khổ A4, chữ Times 13 pt, giãn dòng 1,3-1,5 (đặt bằng `\setstretch{1.1}`, tương đương khoảng 1,3 của Word; `\onehalfspacing` chỉ khoảng 1,25 nên không dùng); danh mục tài liệu tham khảo cỡ `\small`, giãn dòng đơn; đoạn thụt đầu dòng; trang đánh số La Mã cho phần đầu, số Ả Rập từ Chương 1.
- Đề mục đánh số nhiều cấp (1, 1.1, 1.1.1); mỗi chương bắt đầu trang mới.
- Hình, bảng, mã nguồn, công thức đánh số theo chương (Hình 2.1, Bảng 4.3); mọi mục đều được tham chiếu trong văn bản (`\Hinh`, `\Bang`, `\Muc`, `\Chuong`).
- Mọi bảng có nguồn hoặc ghi chú khi số liệu lấy từ tệp kết quả; dùng `\num`/`\SI` với dấu phẩy thập phân.
- Mục lục, danh mục hình, danh mục bảng, danh mục từ viết tắt và tài liệu tham khảo (IEEE, BibTeX) đều có.
- Tổng số trang 60-66 (hiện 66: 11 trang La Mã + phần chính và tài liệu tham khảo).
- Hình quá rộng thì bọc `\resizebox{\linewidth}{!}{..}`; không để Overfull đáng kể (còn 10 cảnh báo, lớn nhất 9,2 pt trong một ô bảng).
- build/ chỉ giữ `main.pdf`; `report.pdf` phải giống `build/main.pdf` (cmp). Build lại sẽ sinh thêm `main.log`, xóa đi nếu cần.

**Điểm mẫu im lặng (cần giáo viên hướng dẫn quyết):**
- Vị trí chú thích bảng: mẫu SOICT đặt DƯỚI bảng, tài liệu này đặt TRÊN bảng (mục 4). Chưa đổi.
- Giãn dòng và cỡ chữ trong bảng, trong listing, và chú thích dưới hình: mẫu không quy định, dùng cỡ nhỏ hơn thân văn bản.
- Cách đặt hình/bảng chuyển trang (float) và để trống cuối chương: mẫu không nói, chấp nhận khoảng trống.
- Định dạng tài liệu tham khảo cho tài liệu web: mẫu không nói, dùng IEEE kèm ngày truy cập.
