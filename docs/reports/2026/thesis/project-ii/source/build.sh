#!/usr/bin/env bash
# Build toàn bộ báo cáo bằng Tectonic (XeTeX). Chạy: bash build.sh
# Kết quả: ../build/main.pdf và bản sao ../report.pdf
# Tectonic tự chạy lại TeX và BibTeX cho đến khi mục lục, tham chiếu chéo,
# danh mục hình/bảng và tài liệu tham khảo ổn định (tối đa 6 lượt).
set -euo pipefail
cd "$(dirname "$0")"
OUT=../build
mkdir -p "$OUT"
tectonic -X compile main.tex --outdir "$OUT" --keep-logs 2>&1 | grep -v '^warning: accessing absolute path' || true
if [ ! -s "$OUT/main.pdf" ]; then echo "BUILD FAILED: không có main.pdf" >&2; exit 1; fi
cp "$OUT/main.pdf" ../report.pdf
# Tóm tắt cảnh báo còn lại
echo "---- Tóm tắt log ----"
grep -E "^!|undefined|Citation .* undefined|Reference .* undefined|Rerun to get" "$OUT/main.log" | sort | uniq -c | head -20 || true
echo "Overfull hbox: $(grep -c 'Overfull \\hbox' "$OUT/main.log" || true)"
echo "PDF: $(cd .. && pwd)/report.pdf"
