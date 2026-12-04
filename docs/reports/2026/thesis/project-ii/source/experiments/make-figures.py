#!/usr/bin/env python3
"""Sinh hinh TikZ, doan ma trich nguyen van va thong ke cho Chuong 4 tu du lieu that.

Chay (tu thu muc source/):  python experiments/make-figures.py

Dau vao (khong sua):
  experiments/results/native-host-perf.json   (rawRoundTripMs, coldStartRaw, memory)
  experiments/results/native-host-tests.json  (ElapsedMs tung ca NH-01..NH-28)
  experiments/results/service-worker-tests.json (group tung ca SW-*)
  module/hakiextendsion/{service_worker.js,native-host/Program.cs,manifest.json}
  experiments/{service-worker-tests,native-host-tests}/*

Dau ra:
  figures/gen-latency.tex, figures/gen-coldmem.tex, figures/gen-cases.tex  (TikZ thuan)
  figures/code/*.txt                      (trich nguyen van tu ma san pham)
  experiments/results/figure-stats.json   (so lieu dan xuat: bin histogram, thong ke ma)
"""
import json
import math
import statistics as st
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent          # .../source
EXP = SRC / "experiments"
RES = EXP / "results"
FIG = SRC / "figures"


def find_module():
    p = SRC
    for _ in range(10):
        m = p / "module" / "hakiextendsion"
        if m.is_dir():
            return m
        p = p.parent
    raise SystemExit("Khong tim thay module/hakiextendsion")


MOD = find_module()


def vn(x, nd=3):
    """So thap phan kieu Viet Nam (dau phay)."""
    s = f"{x:.{nd}f}"
    return s.replace(".", ",")


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


perf = load(RES / "native-host-perf.json")
nh = load(RES / "native-host-v1.0.0.json")
sw = load(RES / "service-worker-v1.0.0.json")
raw = perf["rawRoundTripMs"]
cold = perf["coldStartRaw"]
mem = perf["memory"]
stats = {}

# ---------------------------------------------------------------- Hinh 1
BIN_W, LO, HI = 0.02, 0.12, 0.40
nb = round((HI - LO) / BIN_W)
counts = [0] * nb
over = 0
for v in raw:
    if v >= HI:
        over += 1
    else:
        counts[int((v - LO) / BIN_W + 1e-9)] += 1
assert sum(counts) + over == len(raw) == 1000
med, p95, p99 = perf["roundTripMs"]["median"], perf["roundTripMs"]["p95"], perf["roundTripMs"]["p99"]
blocks = [st.median(raw[i:i + 50]) for i in range(0, 1000, 50)]
stats["latency"] = {
    "binWidthMs": BIN_W, "binLowMs": LO, "counts": counts, "overHiCount": over,
    "blockMedian50": [round(b, 4) for b in blocks],
    "first10Median": st.median(raw[:10]), "rest990Median": st.median(raw[10:]),
    "first50Median": st.median(raw[:50]), "overall": med,
    "above0_6": [(i + 1, v) for i, v in enumerate(raw) if v > 0.6],
    "share_0_16_to_0_20": sum(counts[2:4]) / 10.0,
}

K = 40.0       # cm / ms (histogram)
YS = 0.01      # cm / mau
GAP = 0.5
lines = []
A = lines.append
A("% Sinh boi experiments/make-figures.py tu results/native-host-perf.json (rawRoundTripMs). Khong sua tay.")
A("\\begin{tikzpicture}[font=\\footnotesize,x=1cm,y=1cm]")
A("\\definecolor{hbar}{HTML}{0072B2}\\definecolor{hov}{HTML}{999999}\\definecolor{hred}{HTML}{D55E00}")
A("\\node[anchor=west,font=\\footnotesize\\bfseries] at (-1.6,4.85){(a) Phân bố độ trễ khứ hồi, n = 1000};")
# luoi + truc y
for yv in range(0, 401, 100):
    A(f"\\draw[gray!35] (0,{yv*YS:.2f})--({nb*BIN_W*K+GAP+BIN_W*K:.2f},{yv*YS:.2f});")
    A(f"\\node[anchor=east] at (-0.1,{yv*YS:.2f}){{{yv}}};")
for i, c in enumerate(counts):
    x0 = i * BIN_W * K
    if c:
        A(f"\\fill[hbar] ({x0:.2f},0) rectangle ({x0+BIN_W*K:.2f},{c*YS:.2f});")
        A(f"\\draw[white,thin] ({x0:.2f},0) rectangle ({x0+BIN_W*K:.2f},{c*YS:.2f});")
xo = nb * BIN_W * K + GAP
A(f"\\fill[hov] ({xo:.2f},0) rectangle ({xo+BIN_W*K:.2f},{max(over*YS,0.03):.2f});")
A("\\draw[thick] (0,0)--(0,4.4);")
A(f"\\draw[thick] (0,0)--({xo+BIN_W*K:.2f},0);")
for t in [0.12, 0.16, 0.20, 0.24, 0.28, 0.32, 0.36, 0.40]:
    x = (t - LO) * K
    A(f"\\draw ({x:.2f},0)--({x:.2f},-0.1);\\node[anchor=north] at ({x:.2f},-0.1){{{vn(t,2)}}};")
A(f"\\node[anchor=north] at ({xo+BIN_W*K/2:.2f},-0.1){{$>$0,4}};")
A(f"\\node[anchor=north,align=center] at ({xo/2:.2f},-0.75){{Độ trễ khứ hồi (ms); mỗi cột rộng \\SI{{0,02}}{{ms}}}};")
A("\\node[rotate=90,anchor=south] at (-0.95,2.0){Số mẫu};")
for val, top, name, dy in [(med, 4.35, "trung vị", 0), (p95, 3.35, "p95", 0), (p99, 2.45, "p99", 0)]:
    x = (val - LO) * K
    A(f"\\draw[hred,thick,dashed] ({x:.2f},0)--({x:.2f},{top:.2f});")
    A(f"\\node[hred,anchor=west,inner sep=2pt] at ({x+0.05:.2f},{top-0.12:.2f}){{{name} {vn(val)}}};")
A(f"\\node[anchor=south east,align=right,text width=3.9cm] at ({xo+BIN_W*K+0.1:.2f},0.55){{{over} mẫu từ \\SI{{0,40}}{{ms}} trở lên, lớn nhất \\SI{{{vn(perf['roundTripMs']['max'])}}}{{ms}}}};")
A(f"\\draw[->,thin] ({xo+BIN_W*K/2:.2f},0.58)--({xo+BIN_W*K/2:.2f},0.12);")

# panel (b): chuoi thoi gian
OY = -7.6
XS, YS2 = 12.5 / 1000.0, 6.5   # cm/mau, cm/ms
A(f"\\node[anchor=west,font=\\footnotesize\\bfseries] at (-1.6,{OY+4.75:.2f}){{(b) Độ trễ theo thứ tự mẫu (sau 200 thông điệp khởi động)}};")
for yv in [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]:
    y = OY + yv * YS2
    A(f"\\draw[gray!35] (0,{y:.2f})--(12.6,{y:.2f});\\node[anchor=east] at (-0.1,{y:.2f}){{{vn(yv,1)}}};")
A(f"\\draw[thick] (0,{OY})--(0,{OY+0.6*YS2+0.2:.2f});\\draw[thick] (0,{OY})--(12.6,{OY});")
for xv in range(0, 1001, 200):
    x = xv * XS
    A(f"\\draw ({x:.2f},{OY})--({x:.2f},{OY-0.1:.2f});\\node[anchor=north] at ({x:.2f},{OY-0.1:.2f}){{{xv}}};")
A(f"\\node[anchor=north] at (6.3,{OY-0.75:.2f}){{Thứ tự mẫu đo (1 đến 1000)}};")
A(f"\\node[rotate=90,anchor=south] at (-1.15,{OY+1.95:.2f}){{Độ trễ (ms)}};")
pts = []
for i, v in enumerate(raw):
    if v <= 0.6:
        pts.append(f"\\fill[hbar,opacity=0.55] ({(i+0.5)*XS:.3f},{OY+v*YS2:.3f}) circle (0.9pt);")
lines.extend(pts)
for val, name, col in [(med, "trung vị", "hred"), (p99, "p99", "hred")]:
    y = OY + val * YS2
    A(f"\\draw[{col},dashed,thick] (0,{y:.3f})--(12.6,{y:.3f});")
A(f"\\node[hred,anchor=south east,inner sep=1pt] at (12.6,{OY+p99*YS2:.3f}){{p99 {vn(p99)}}};")
A(f"\\node[hred,anchor=north east,inner sep=1pt] at (12.6,{OY+0.115*YS2:.3f}){{trung vị {vn(med)}}};")
# trung vi tung khoi 50 mau
poly = " -- ".join(f"({(i*50+25)*XS:.3f},{OY+b*YS2:.3f})" for i, b in enumerate(blocks))
A(f"\\draw[black,thick] {poly};")
for i, b in enumerate(blocks):
    A(f"\\fill[black] ({(i*50+25)*XS:.3f},{OY+b*YS2:.3f}) circle (1.6pt);")
# ngoai khung tren 0.6
for i, v in enumerate(raw):
    if v > 0.6:
        x = (i + 0.5) * XS
        yt = OY + 0.6 * YS2 + 0.12
        A(f"\\fill[hred] ({x-0.09:.3f},{yt-0.1:.3f})--({x+0.09:.3f},{yt-0.1:.3f})--({x:.3f},{yt+0.08:.3f})--cycle;")
        # hai diem ngoai khung sat nhau: nhan 2,489 nam tren tam giac, nhan 2,053 nam ben phai, thap hon
        if v > 2.2:
            A(f"\\node[hred,anchor=south,inner sep=1pt] at ({x:.3f},{yt+0.1:.3f}){{{vn(v)}}};")
        else:
            A(f"\\node[hred,anchor=west,inner sep=1pt] at ({x+0.15:.3f},{yt-0.08:.3f}){{{vn(v)}}};")
# mau dau
A(f"\\node[anchor=west,inner sep=1pt] at (0.55,{OY+0.465*YS2+0.1:.3f}){{mẫu 1: {vn(raw[0])}}};")
# chu giai
LY = OY - 1.85
A(f"\\fill[hbar,opacity=0.55] (0.2,{LY:.2f}) circle (1.2pt);\\node[anchor=west] at (0.4,{LY:.2f}){{một mẫu}};")
A(f"\\draw[black,thick] (4.0,{LY:.2f})--(4.5,{LY:.2f});\\fill[black] (4.25,{LY:.2f}) circle (1.6pt);\\node[anchor=west] at (4.6,{LY:.2f}){{trung vị mỗi 50 mẫu}};")
LY2 = LY - 0.45
A(f"\\draw[hred,dashed,thick] (0.0,{LY2:.2f})--(0.5,{LY2:.2f});\\node[anchor=west] at (0.6,{LY2:.2f}){{trung vị và p99 toàn bộ}};")
A(f"\\fill[hred] (6.55,{LY2-0.07:.2f})--(6.75,{LY2-0.07:.2f})--(6.65,{LY2+0.1:.2f})--cycle;\\node[anchor=west] at (6.85,{LY2:.2f}){{ngoài khung (trên 0,6 ms)}};")
A("\\end{tikzpicture}")
(FIG / "gen-latency.tex").write_text("\n".join(lines) + "\n", encoding="utf-8")

# ---------------------------------------------------------------- Hinh 2
lines = []
A = lines.append
A("% Sinh boi experiments/make-figures.py tu results/native-host-perf.json (coldStartRaw, memory). Khong sua tay.")
A("\\begin{tikzpicture}[font=\\footnotesize]")
A("\\definecolor{cb}{HTML}{0072B2}\\definecolor{cg}{HTML}{999999}\\definecolor{cr}{HTML}{D55E00}")
# (a) khoi dong nguoi
H = 4.2
S = H / 520.0
cm = perf["coldStartMs"]
A(f"\\node[anchor=south west,font=\\footnotesize\\bfseries] at (-1.3,{H+1.6:.2f}){{(a) Khởi động nguội, n = 20}};")
A(f"\\node[anchor=south west,align=left] at (-1.3,{H+0.5:.2f}){{đường đen nét đứt: trung vị {vn(cm['median'])} ms;\\\\ nhỏ nhất {vn(cm['min'])} ms; lớn nhất {vn(cm['max'])} ms}};")
for yv in range(0, 501, 100):
    y = yv * S
    A(f"\\draw[gray!35] (0,{y:.3f})--(5.8,{y:.3f});\\node[anchor=east] at (-0.1,{y:.3f}){{{yv}}};")
A(f"\\draw[thick] (0,0)--(0,{H:.2f});\\draw[thick] (0,0)--(5.8,0);")
for i, v in enumerate(cold):
    x = 0.3 + i * 0.27
    A(f"\\fill[cb] ({x:.2f},{v*S:.3f}) circle (2pt);")
for xi in [1, 5, 10, 15, 20]:
    x = 0.3 + (xi - 1) * 0.27
    A(f"\\draw ({x:.2f},0)--({x:.2f},-0.1);\\node[anchor=north] at ({x:.2f},-0.1){{{xi}}};")
A("\\node[anchor=north] at (2.9,-0.7){Lần đo};")
A(f"\\node[rotate=90,anchor=south] at (-1.0,{H/2:.2f}){{Thời gian (ms)}};")
A(f"\\draw[cr,thick,dashed] (0,{500*S:.3f})--(5.8,{500*S:.3f});")
A(f"\\node[cr,anchor=south east,inner sep=2pt,yshift=3pt] at (5.8,{500*S:.3f}){{ngưỡng NFR-01: 500}};")
A(f"\\draw[black,dashed] (0,{cm['median']*S:.3f})--(5.8,{cm['median']*S:.3f});")
# (b) bo nho
OX = 7.9
S2 = H / 75.0
A(f"\\node[anchor=south west,font=\\footnotesize\\bfseries] at ({OX-1.3:.2f},{H+1.6:.2f}){{(b) Bộ nhớ của \\nativehost}};")
for yv in range(0, 71, 10):
    y = yv * S2
    A(f"\\draw[gray!35] ({OX},{y:.3f})--({OX+4.9},{y:.3f});\\node[anchor=east] at ({OX-0.1},{y:.3f}){{{yv}}};")
A(f"\\draw[thick] ({OX},0)--({OX},{H:.2f});\\draw[thick] ({OX},0)--({OX+4.9},0);")
bars = [
    (mem["workingSetAfterFirstMessageMiB"], "cb", "1"),
    (mem["workingSetAfterWarmupMiB"], "cb", "200"),
    (mem["workingSetAfter1200MessagesMiB"], "cb", "1200"),
    (mem["privateBytesAfterMiB"], "cg", "riêng"),
]
for i, (v, c, lab) in enumerate(bars):
    x0 = OX + 0.2 + i * 1.18
    A(f"\\fill[{c}] ({x0:.2f},0) rectangle ({x0+0.85:.2f},{v*S2:.3f});")
    A(f"\\node[anchor=south,inner sep=2pt,yshift=2pt] at ({x0+0.425:.3f},{v*S2:.3f}){{{vn(v,2)}}};")
    A(f"\\node[anchor=north] at ({x0+0.425:.3f},-0.1){{{lab}}};")
A(f"\\node[anchor=north,align=center] at ({OX+2.45},-0.7){{Số thông điệp đã xử lý\\\\ (cột xám {{\\itshape riêng}}: bộ nhớ riêng sau 1200)}};")
A(f"\\node[rotate=90,anchor=south] at ({OX-1.0:.2f},{H/2:.2f}){{MiB}};")
A(f"\\draw[cr,thick,dashed] ({OX},{64*S2:.3f})--({OX+4.9},{64*S2:.3f});")
A(f"\\node[cr,anchor=south east,inner sep=2pt,yshift=3pt] at ({OX+4.9},{64*S2:.3f}){{ngưỡng NFR-01: 64}};")
A("\\end{tikzpicture}")
(FIG / "gen-coldmem.tex").write_text("\n".join(lines) + "\n", encoding="utf-8")

# ---------------------------------------------------------------- Hinh 3
cases = [(c["Id"], c["ElapsedMs"]) for c in nh["cases"]]
assert len(cases) == 28
NORESP = {"NH-12", "NH-13", "NH-14", "NH-16", "NH-17", "NH-18"}
LIMIT = {"NH-15", "NH-19"}
ERR = {"NH-25", "NH-26", "NH-27", "NH-28"}


def group(i):
    if i in ERR:
        return "err"
    if i in LIMIT:
        return "lim"
    if i in NORESP:
        return "nor"
    return "ok"


style = {  # mau, hinh danh dau
    "ok": ("0072B2", "circle"),
    "nor": ("009E73", "square"),
    "lim": ("E69F00", "diamond"),
    "err": ("D55E00", "triangle"),
}
RP = 0.335
SX = 4.3
X0 = math.log10(50)


def px(v):
    return (math.log10(v) - X0) * SX


def marker(kind, col, x, y):
    if kind == "circle":
        return f"\\fill[{col}] ({x:.3f},{y:.3f}) circle (2.3pt);"
    if kind == "square":
        return f"\\fill[{col}] ({x-0.075:.3f},{y-0.075:.3f}) rectangle ({x+0.075:.3f},{y+0.075:.3f});"
    if kind == "diamond":
        return f"\\fill[{col}] ({x:.3f},{y+0.1:.3f})--({x+0.1:.3f},{y:.3f})--({x:.3f},{y-0.1:.3f})--({x-0.1:.3f},{y:.3f})--cycle;"
    return f"\\fill[{col}] ({x-0.1:.3f},{y-0.08:.3f})--({x+0.1:.3f},{y-0.08:.3f})--({x:.3f},{y+0.11:.3f})--cycle;"


lines = []
A = lines.append
A("% Sinh boi experiments/make-figures.py tu results/native-host-tests.json (ElapsedMs). Khong sua tay.")
A("\\begin{tikzpicture}[font=\\footnotesize]")
for k, (hexv, _) in style.items():
    A(f"\\definecolor{{c{k}}}{{HTML}}{{{hexv}}}")
n = len(cases)
top = 0.5
A(f"\\draw[thick] (0,0.2)--(0,{-(n-1)*RP-0.3:.3f});")
ybase = -(n - 1) * RP - 0.3
A(f"\\draw[thick] (0,{ybase:.3f})--({px(10000):.3f},{ybase:.3f});")
for t in [50, 100, 200, 500, 1000, 2000, 5000, 10000]:
    x = px(t)
    A(f"\\draw[gray!35] ({x:.3f},{ybase:.3f})--({x:.3f},0.2);")
    A(f"\\draw ({x:.3f},{ybase:.3f})--({x:.3f},{ybase-0.1:.3f});\\node[anchor=north] at ({x:.3f},{ybase-0.1:.3f}){{{t}}};")
A(f"\\node[anchor=north] at ({px(700):.3f},{ybase-0.75:.3f}){{Thời gian của cả ca kiểm thử (ms, thang logarit)}};")
for i, (cid, ms) in enumerate(cases):
    y = -i * RP
    g = group(cid)
    col = f"c{g}"
    A(f"\\node[anchor=east,inner sep=2pt] at (-0.05,{y:.3f}){{{cid}}};")
    A(f"\\draw[{col},thin] (0,{y:.3f})--({px(ms):.3f},{y:.3f});")
    A(marker(style[g][1], col, px(ms), y))
    A(f"\\node[anchor=west,inner sep=2pt] at ({px(ms)+0.12:.3f},{y:.3f}){{{vn(ms,1)}}};")
for val, lab, anchor in [(3000, "3000", "east"), (5000, "5000", "west")]:
    x = px(val)
    A(f"\\draw[black,dashed,thick] ({x:.3f},{ybase:.3f})--({x:.3f},0.45);")
dx = 0.08
A(f"\\node[anchor=south east,inner sep=1pt] at ({px(3000)-dx:.3f},0.35){{3000 chờ kết nối}};")
A(f"\\node[anchor=south west,inner sep=1pt] at ({px(5000)+dx:.3f},0.35){{5000 chờ phản hồi}};")
# chu giai
names = [("ok", "ca thường (có phản hồi)"), ("nor", "host thoát, không phản hồi"),
         ("lim", "ca giữ giới hạn"), ("err", "đường lỗi và phục hồi")]
for j, (k, lab) in enumerate(names):
    lx = px(50) + (j % 2) * 5.2
    y = ybase - 1.5 - (j // 2) * 0.45
    A(marker(style[k][1], f"c{k}", lx, y))
    A(f"\\node[anchor=west,inner sep=2pt] at ({lx+0.2:.3f},{y:.3f}){{{lab}}};")
A("\\end{tikzpicture}")
(FIG / "gen-cases.tex").write_text("\n".join(lines) + "\n", encoding="utf-8")
stats["cases"] = {"elapsedMs": dict(cases),
                  "groups": {k: [c for c, _ in cases if group(c) == k] for k in style},
                  "baselineNH18Ms": dict(cases)["NH-18"]}

# ---------------------------------------------------------------- Doan ma nguyen van
CODE = FIG / "code"
CODE.mkdir(exist_ok=True)


def excerpt(src, a, b, out):
    txt = Path(src).read_text(encoding="utf-8").replace("\r\n", "\n").split("\n")
    seg = txt[a - 1:b]
    assert all(ord(ch) < 128 for ln in seg for ch in ln), f"khong ASCII: {out}"
    (CODE / out).write_text("\n".join(seg) + "\n", encoding="utf-8")


SWJ = EXP / "baseline" / "service_worker.v1.0.0.js"  # bản đã phát hành; mã nguồn hiện tại đã sửa, xem Chương 5
PCS = EXP / "baseline" / "Program.v1.0.0.cs"
excerpt(SWJ, 21, 28, "sw-istrackable.txt")
excerpt(SWJ, 65, 95, "sw-sendactivetab.txt")
excerpt(PCS, 56, 74, "host-readnative.txt")
excerpt(PCS, 86, 106, "host-readexactly.txt")
excerpt(PCS, 142, 170, "host-forward.txt")


# ---------------------------------------------------------------- Thong ke ma nguon
def wcl(p):
    return Path(p).read_bytes().count(b"\n")


prod = {"service_worker.js": wcl(SWJ), "native-host/Program.cs": wcl(PCS), "manifest.json": wcl(MOD / "manifest.json")}
tests = {
    "service-worker-tests/harness.js": wcl(EXP / "service-worker-tests/harness.js"),
    "service-worker-tests/run-tests.js": wcl(EXP / "service-worker-tests/run-tests.js"),
    "service-worker-tests/scenarios.js": wcl(EXP / "service-worker-tests/scenarios.js"),
    "service-worker-tests/variants.js": wcl(EXP / "service-worker-tests/variants.js"),
    "native-host-tests/Program.cs": wcl(EXP / "native-host-tests/Program.cs"),
    "native-host-tests/PayloadTests.cs": wcl(EXP / "native-host-tests/PayloadTests.cs"),
}
grp = {}
for c in sw["cases"]:
    g = grp.setdefault(c["group"], [0, 0])
    g[0] += 1
    g[1] += 1 if c["pass"] else 0
stats["code"] = {"product": prod, "tests": tests,
                 "productTotal": sum(prod.values()), "testsTotal": sum(tests.values()),
                 "ratioAll": sum(tests.values()) / sum(prod.values()),
                 "swSuiteRatio": (tests["service-worker-tests/harness.js"] + tests["service-worker-tests/run-tests.js"]) / prod["service_worker.js"],
                 "swGroups": grp, "nhCases": len(nh["cases"])}
(RES / "figure-stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
print("OK", json.dumps(stats["code"], ensure_ascii=False))
