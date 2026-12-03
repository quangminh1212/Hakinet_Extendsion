#!/usr/bin/env python
"""Render trang PDF sang PNG để kiểm tra bằng mắt (máy này không có pdftoppm).
Dùng: python render-pages.py <file.pdf> <thư-mục-ra> [trang-đầu] [trang-cuối] [dpi]
Trang đánh số từ 1."""
import sys, os
import fitz  # PyMuPDF

pdf, out = sys.argv[1], sys.argv[2]
first = int(sys.argv[3]) if len(sys.argv) > 3 else 1
doc = fitz.open(pdf)
last = int(sys.argv[4]) if len(sys.argv) > 4 else doc.page_count
dpi = int(sys.argv[5]) if len(sys.argv) > 5 else 70
os.makedirs(out, exist_ok=True)
for i in range(first - 1, min(last, doc.page_count)):
    p = os.path.join(out, "p%03d.png" % (i + 1))
    doc[i].get_pixmap(dpi=dpi).save(p)
    print(p)
print("pages:", doc.page_count)
