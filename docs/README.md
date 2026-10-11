# Tài liệu dự án

Thư mục này lưu các báo cáo của repo cùng tệp nguồn đi kèm. Tất cả PDF của dự án được giữ bên dưới `docs/`.

## Quy ước lưu trữ

- Phân loại theo loại tài liệu, năm và kỳ: `reports/<year>/<type>/<period>/`.
- Dùng tên đường dẫn ASCII chữ thường theo `kebab-case`; giữ nguyên ngôn ngữ và tiêu đề trong nội dung tài liệu.
- Ghi ngày đầy đủ theo ISO 8601 (`YYYY-MM-DD`) khi tài liệu nêu rõ ngày; không tự suy ra ngày còn thiếu.
- Đặt bản PDF phát hành tại `report.pdf`, tệp nguồn tại `source/` và đầu ra build cần lưu tại `build/`.
- Duy trì mục lục này với kỳ báo cáo, tiêu đề và liên kết tới bản phát hành cùng nguồn.

## Danh mục

### 2026 · Tuần 1–2

- **Tài liệu:** Báo cáo chọn đề tài — extension hỗ trợ đo thời gian sử dụng web.
- **Bản phát hành:** [report.pdf](reports/2026/weekly/weeks-01-02/report.pdf).
- **Nguồn:** Chưa có tệp nguồn trong `docs/`.

### 2026 · Tuần 3 (2026-10-05–2026-10-11)

- **Tài liệu:** Báo cáo phân tích nghiệp vụ.
- **Bản phát hành:** [report.pdf](reports/2026/weekly/week-03/report.pdf).
- **Nguồn:** [report.tex](reports/2026/weekly/week-03/source/report.tex), [chapter-02-business-analysis.tex](reports/2026/weekly/week-03/source/chapter-02-business-analysis.tex), [PGF support file](reports/2026/weekly/week-03/source/pgflibraryshapes.geometric.code.tex).
- **Bản build lưu lại:** [generated-output-2026-10-11.pdf](reports/2026/weekly/week-03/build/generated-output-2026-10-11.pdf). Bản này được giữ để bảo toàn đầu ra đã có và trùng byte với PDF phát hành tại thời điểm sắp xếp.
