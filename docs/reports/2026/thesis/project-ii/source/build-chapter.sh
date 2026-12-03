#!/usr/bin/env bash
# Build RIÊNG một tệp chương / phần đầu.
# Dùng: bash build-chapter.sh <tệp .tex> <tên-job>
#   ví dụ: bash build-chapter.sh chapters/chuong-2-khao-sat.tex ch2
# Kết quả: ../build/<tên-job>/_t-<tên-job>.pdf (và log). Nhiều job chạy song song được
# vì mỗi job có wrapper _t-<tên-job>.tex và thư mục build riêng.
# Tham chiếu tới nhãn ở chương khác hiện ?? là bình thường. Wrapper bị xóa khi kết thúc
# (đặt KEEP=1 để giữ lại).
set -uo pipefail
if [ $# -lt 2 ]; then echo "Dùng: $0 <tệp-chương.tex> <tên-job>" >&2; exit 2; fi
cd "$(dirname "$0")"
SRC="$1"; JOB="$2"
[ -f "$SRC" ] || { echo "Không thấy tệp: $SRC" >&2; exit 2; }
REL=$(realpath --relative-to=. "$SRC" 2>/dev/null || echo "$SRC")
REL=${REL//\\//}
W="_t-$JOB"
OUT="../build/$JOB"
mkdir -p "$OUT"
[ -z "${KEEP:-}" ] && trap 'rm -f "$W.tex"' EXIT

PRE='\pagenumbering{arabic}'
case "$REL" in
  frontmatter/bia*) PRE='' ;;
  frontmatter/*) PRE='\pagenumbering{roman}' ;;
esac
# Đánh số chương đúng theo tên tệp chuong-N-...
N=$(echo "$REL" | sed -n 's#.*chuong-\([0-9]\+\)-.*#\1#p')
if [ -n "$N" ]; then PRE="$PRE\\setcounter{chapter}{$((N-1))}"; fi
{
  echo '\documentclass[a4paper,12pt,twoside]{report}'
  echo '\input{preamble}'
  echo '\begin{document}'
  echo "$PRE"
  echo "\\input{${REL%.tex}}"
  if grep -q '\\cite' "$SRC"; then
    echo '\clearpage'
    echo '\bibliographystyle{IEEEtran}'
    echo '\bibliography{references}'
  fi
  echo '\end{document}'
} > "$W.tex"

tectonic -X compile "$W.tex" --outdir "$OUT" --keep-logs 2>&1 | grep -v '^warning: accessing absolute path'
echo "---- Tóm tắt log ($JOB) ----"
grep -E "^!|Citation .* undefined" "$OUT/$W.log" | sort | uniq -c | head -20 || true
if [ -s "$OUT/$W.pdf" ]; then echo "PDF: $(cd "$OUT" && pwd)/$W.pdf"; else echo "BUILD FAILED ($JOB)" >&2; exit 1; fi
