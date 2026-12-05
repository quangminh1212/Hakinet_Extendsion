'use strict';
// Sinh hình/bảng TikZ cho mục mô hình tính thời lượng từ results/time-accounting.json (không gõ tay số liệu).
// Chạy: node experiments/time-accounting/make-figures.js  ->  figures/gen-5-ta-*.tex
const fs = require('fs');
const path = require('path');
const R = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'results', 'time-accounting.json'), 'utf8'));
const OUT = path.join(__dirname, '..', '..', 'figures');
const { gridify } = require('../grid-table');
const w = (n, s) => fs.writeFileSync(path.join(OUT, n), gridify(s), 'utf8');
const f = (x, d) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d);
const num = (x, d = 1) => `\\num{${f(x, d).replace('.', ',')}}`;
const HEAD = (src) => `% Sinh bởi experiments/time-accounting/make-figures.js từ results/time-accounting.json (${src}). Không sửa tay.\n`;
const res = R.results;
const SHORT = { S1: 'S1 sự kiện tab (mã gốc)', S1d: 'S1d bỏ khử trùng', S2o: 'S2o gốc + tiêu điểm/rảnh', S2: 'S2 bỏ khử trùng + tiêu điểm/rảnh', S2x: 'S2x S2, không cắt khi phát tiếng', S3_1: 'S3 tiêu đề, N=1 s', S3_5: 'S3 tiêu đề, N=5 s', S3_15: 'S3 tiêu đề, N=15 s', S4: 'S4 chỉ DNS', S5: 'S5 lịch sử (tại T)', S5f: 'S5f lịch sử (đóng tại T)' };
const COLORS = '\\definecolor{hbar}{HTML}{0072B2}\\definecolor{hred}{HTML}{D55E00}\\definecolor{hgrn}{HTML}{009E73}\n';

// ---------- Hình 1: sai số theo URL, tách thừa/thiếu ----------
{
  const keys = ['S1', 'S1d', 'S2o', 'S2', 'S2x', 'S3_1', 'S3_5', 'S3_15', 'S4', 'S5', 'S5f'];
  const X = 7.6 / 240, rowH = 0.62;
  let t = HEAD('overall.url') + '\\begin{tikzpicture}[font=\\footnotesize,x=1cm,y=1cm]\n' + COLORS;
  const H = keys.length * rowH;
  for (const v of [0, 50, 100, 150, 200]) t += `\\draw[gray!35](${f(v * X, 2)},0)--(${f(v * X, 2)},${f(H, 2)});\\node[below]at(${f(v * X, 2)},0){${v}};\n`;
  keys.forEach((k, i) => {
    const y = H - (i + 1) * rowH + 0.08, h = rowH - 0.16; const o = res[k].overall.url;
    t += `\\node[anchor=east,align=right]at(-0.1,${f(y + h / 2, 2)}){${SHORT[k]}};\n`;
    t += `\\fill[hred](0,${f(y, 2)})rectangle(${f(o.overPct * X, 3)},${f(y + h, 2)});\n`;
    t += `\\fill[hbar](${f(o.overPct * X, 3)},${f(y, 2)})rectangle(${f((o.overPct + o.underPct) * X, 3)},${f(y + h, 2)});\n`;
    t += `\\node[anchor=west]at(${f((o.overPct + o.underPct) * X + 0.08, 3)},${f(y + h / 2, 2)}){${num(o.absErrPct, 1)}};\n`;
  });
  t += `\\node[below=0.45cm]at(${f(120 * X, 2)},0){Sai số tuyệt đối theo URL / thời lượng chân lý (\\%)};\n`;
  t += `\\begin{scope}[shift={(${f(60 * X, 2)},${f(H + 0.45, 2)})}]\\fill[hred](0,0)rectangle(0.3,0.22);\\node[right]at(0.35,0.11){Thừa (gán quá mức)};\\fill[hbar](3.5,0)rectangle(3.8,0.22);\\node[right]at(3.85,0.11){Thiếu (bỏ sót)};\\end{scope}\n`;
  t += '\\end{tikzpicture}\n';
  w('gen-5-ta-error.tex', t);
}

// ---------- Hình 2: bản đồ nhiệt kịch bản x chiến lược (sai số URL, %) ----------
{
  const cols = ['S1', 'S2', 'S2x', 'S3_5', 'S4', 'S5'];
  const head = { S1: 'S1', S2: 'S2', S2x: 'S2x', S3_5: 'S3 (5 s)', S4: 'S4', S5: 'S5' };
  const rows = Object.keys(res.S1.scenarios);
  const rname = { rapid_switch: 'Chuyển tab nhanh', long_read: 'Đọc lâu một tab', spa_nav: 'Điều hướng SPA', multi_window: 'Nhiều cửa sổ', app_switch: 'Rời sang ứng dụng khác', away_5min: 'Bỏ đi 5 phút', screen_lock: 'Khóa màn hình', bg_music: 'Tab nền phát nhạc', incognito: 'Ẩn danh', passive_watch: 'Xem thụ động' };
  const cw = 1.5, ch = 0.55, x0 = 4.4;
  let t = HEAD('scenarios.*.url.absErrPct') + '\\begin{tikzpicture}[font=\\footnotesize,x=1cm,y=1cm]\n' + COLORS;
  cols.forEach((c, j) => { t += `\\node[font=\\footnotesize\\bfseries]at(${f(x0 + j * cw + cw / 2, 2)},${f(ch * 0.7, 2)}){${head[c]}};\n`; });
  const all = [...rows, 'overall'];
  all.forEach((rid, i) => {
    const y = -i * ch - (rid === 'overall' ? 0.15 : 0);
    t += `\\node[anchor=east${rid === 'overall' ? ',font=\\footnotesize\\bfseries' : ''}]at(${x0 - 0.1},${f(y, 2)}){${rid === 'overall' ? 'Tổng cả 10 kịch bản' : rname[rid]}};\n`;
    cols.forEach((c, j) => {
      const v = (rid === 'overall' ? res[c].overall : res[c].scenarios[rid]).url.absErrPct;
      const pctFill = Math.min(100, Math.round(v));
      t += `\\fill[hred!${pctFill}!white](${f(x0 + j * cw, 2)},${f(y - ch / 2 + 0.02, 2)})rectangle(${f(x0 + (j + 1) * cw - 0.04, 2)},${f(y + ch / 2 - 0.02, 2)});\n`;
      t += `\\node[text=${pctFill > 70 ? 'white' : 'black'}]at(${f(x0 + j * cw + cw / 2 - 0.02, 2)},${f(y, 2)}){${Math.round(v)}};\n`;
    });
  });
  t += `\\node[anchor=north west,font=\\scriptsize,align=left]at(${x0 - 4.3},${f(-all.length * ch - 0.05, 2)}){Màu bão hòa ở 100\\%; số trong ô là sai số URL (\\%), có thể vượt 100\\%.};\n`;
  t += '\\end{tikzpicture}\n';
  w('gen-5-ta-heat.tex', t);
}

// ---------- Hình 3: S3, sai số theo chu kỳ thăm dò N và mức trùng tiêu đề ----------
{
  const sp = R.sensitivity.titlePolling; const Ns = [1, 5, 15, 60];
  const W = 7.2, H = 5.0, ymax = 100;
  const X = (i) => i * W / (Ns.length - 1), Y = (v) => Math.min(v, ymax) / ymax * H;
  let t = HEAD('sensitivity.titlePolling') + '\\begin{tikzpicture}[font=\\footnotesize,x=1cm,y=1cm]\n' + COLORS;
  for (const v of [0, 20, 40, 60, 80, 100]) t += `\\draw[gray!35](0,${f(Y(v), 2)})--(${W},${f(Y(v), 2)});\\node[left]at(0,${f(Y(v), 2)}){${v}};\n`;
  Ns.forEach((n, i) => { t += `\\node[below]at(${f(X(i), 2)},0){${n}};\n`; });
  t += `\\draw[thick](0,0)--(${W},0);\\draw[thick](0,0)--(0,${H});\n`;
  t += `\\node[below=0.5cm]at(${W / 2},0){Chu kỳ thăm dò tiêu đề N (giây)};\\node[rotate=90]at(-1.0,${H / 2}){Sai số tuyệt đối (\\%)};\n`;
  const series = [
    ['domain', 'url', 'hred', 'solid', 'Mọi trang cùng tên miền chung tiêu đề (mức URL)'],
    ['scenario', 'url', 'hbar', 'solid', 'Tiêu đề như kịch bản (mức URL)'],
    ['unique', 'url', 'hgrn', 'solid', 'Mọi tiêu đề duy nhất (mức URL)'],
    ['scenario', 'dom', 'hbar', 'dashed', 'Tiêu đề như kịch bản (mức tên miền)'],
  ];
  series.forEach(([mode, lv, col, dash], k) => {
    const pts = Ns.map((n, i) => `(${f(X(i), 2)},${f(Y(sp[mode][n][lv === 'url' ? 'urlAbsErrPct' : 'domAbsErrPct']), 2)})`);
    t += `\\draw[${col},thick,${dash}]${pts.join('--')};\n`;
    Ns.forEach((n, i) => { t += `\\fill[${col}]${pts[i]}circle(0.06);\n`; });
  });
  const s2x = res.S2x.overall.url.absErrPct, s1 = res.S1.overall.url.absErrPct;
  t += `\\draw[gray,dotted,thick](0,${f(Y(s2x), 2)})--(${W},${f(Y(s2x), 2)});\\node[anchor=south east,gray!40!black]at(${W},${f(Y(s2x), 2)}){S2x: ${num(s2x, 1)}};\n`;
  t += `\\draw[gray,dotted,thick](0,${f(Y(s1), 2)})--(${W},${f(Y(s1), 2)});\\node[anchor=south east,gray!40!black]at(${W},${f(Y(s1), 2)}){S1 (mã gốc): ${num(s1, 1)}};\n`;
  series.forEach(([m, l, col, dash, lab], k) => { t += `\\draw[${col},thick,${dash}](${W + 0.4},${f(H - 0.2 - k * 0.85, 2)})--(${W + 0.9},${f(H - 0.2 - k * 0.85, 2)});\\node[anchor=west,font=\\scriptsize,align=left,text width=4.2cm]at(${W + 0.95},${f(H - 0.2 - k * 0.85, 2)}){${lab}};\n`; });
  t += '\\end{tikzpicture}\n';
  w('gen-5-ta-s3.tex', t);
}

// ---------- Bảng tổng hợp ----------
{
  const keys = ['S1', 'S1d', 'S2o', 'S2', 'S2x', 'S3_1', 'S3_5', 'S3_15', 'S4', 'S5', 'S5f'];
  const dash = (x, d = 1) => x === null || x === undefined ? '--' : num(x, d);
  let t = HEAD('results.*.overall') + '\\footnotesize\\begin{tabular}{@{}lrrrrrrr@{}}\n\\toprule\n\\textbf{Chiến lược} & \\textbf{URL} & \\textbf{Thừa} & \\textbf{Thiếu} & \\textbf{Miền} & \\textbf{Dừng} & \\textbf{Trễ} & \\textbf{Tách}\\\\\n\\midrule\n';
  for (const k of keys) {
    const o = res[k].overall, la = o.url.latency;
    t += `${SHORT[k]} & ${num(o.url.absErrPct)} & ${num(o.url.overPct)} & ${num(o.url.underPct)} & ${num(o.dom.absErrPct)} & ${dash(la.stopDetectedPct, 0)} & ${dash(la.startMeanS)} & ${dash(o.pathSep.distinguishedPct, 0)}\\\\\n`;
  }
  t += '\\bottomrule\n\\end{tabular}\n';
  w('gen-5-ta-table.tex', t);
}
console.log('đã ghi figures/gen-5-ta-{error,heat,s3,table}.tex');
