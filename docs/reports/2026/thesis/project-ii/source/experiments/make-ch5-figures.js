'use strict';
// Sinh các đoạn TikZ/bảng cho chương 5 trực tiếp từ results/*.json (không gõ tay số liệu).
// Chạy: node experiments/make-ch5-figures.js   (từ thư mục source/)  ->  figures/gen-5-*.tex
const fs = require('fs');
const path = require('path');
const R = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'results', f), 'utf8'));
const OUT = path.join(__dirname, '..', 'figures');
const { gridify } = require('./grid-table');
const w = (name, s) => fs.writeFileSync(path.join(OUT, name), gridify(s), 'utf8');
const f2 = (x, d) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d);
const num = (x, d) => `\\num{${f2(x, d).replace('.', ',')}}`;
const numAuto = (x) => { const d = x >= 100 ? 1 : x >= 10 ? 2 : 3; return num(x, d); };
const pct = (x) => `\\num{${String(x).replace('.', ',')}}`;

// ---------- E1: cột nhóm ----------
{
  const d = R('dedupe-ablation.json');
  const sc = d.scenarios;
  const W = 2.7, H = 5.0, ymax = 40; // cm mỗi nhóm, chiều cao trục
  const bw = 0.95;
  let t = '\\begin{tikzpicture}[x=1cm,y=1cm]\n';
  for (const v of [0, 10, 20, 30, 40]) {
    const y = v / ymax * H;
    t += `\\draw[gray!40] (0,${f2(y, 3)})--(${f2(W * sc.length, 2)},${f2(y, 3)});\\node[left,font=\\footnotesize] at (0,${f2(y, 3)}){${v}};\n`;
  }
  t += `\\draw[thick](0,0)--(${f2(W * sc.length, 2)},0);\\draw[thick](0,0)--(0,${H});\n`;
  t += `\\node[rotate=90,font=\\footnotesize] at (-0.95,${H / 2}){Số thông điệp \\code{postMessage}};\n`;
  sc.forEach((s, i) => {
    const x0 = i * W + 0.3;
    const bars = [[s.postsOriginal, 'gray!45', 'Có khử trùng'], [s.postsNoDedupe, 'red!60!black', 'Bỏ khử trùng']];
    bars.forEach(([v, col], j) => {
      const x = x0 + j * (bw + 0.05);
      const fill = j === 0 ? 'fill=blue!45!black!45' : 'fill=red!65!black!70';
      t += `\\draw[${fill},draw=black] (${f2(x, 3)},0) rectangle (${f2(x + bw, 3)},${f2(v / ymax * H, 3)});\n`;
      t += `\\node[above,font=\\footnotesize] at (${f2(x + bw / 2, 3)},${f2(v / ymax * H, 3)}){${v}};\n`;
    });
    t += `\\node[below,font=\\footnotesize] at (${f2(x0 + bw + 0.025, 3)},0){${s.id}};\n`;
    t += `\\node[below,font=\\scriptsize,gray!30!black] at (${f2(x0 + bw + 0.025, 3)},-0.45){${s.events} sự kiện};\n`;
  });
  // chú thích
  t += `\\begin{scope}[shift={(${f2(W * sc.length - 4.9, 2)},${H + 0.7})}]\n`;
  t += '\\draw[fill=blue!45!black!45](0,0)rectangle(0.3,0.25);\\node[right,font=\\footnotesize]at(0.35,0.125){Mã gốc (có khử trùng)};\n';
  t += '\\draw[fill=red!65!black!70](0,-0.5)rectangle(0.3,-0.25);\\node[right,font=\\footnotesize]at(0.35,-0.375){Bản bỏ khử trùng};\n';
  t += '\\end{scope}\n\\end{tikzpicture}\n';
  w('gen-5-ablation-chart.tex', t);

  let tb = '\\begin{tabularx}{\\textwidth}{@{}>{\\raggedright\\arraybackslash}Xrrrr@{}}\n\\toprule\n\\textbf{Kịch bản} & \\textbf{Sự kiện} & \\textbf{Có khử trùng} & \\textbf{Bỏ khử trùng} & \\textbf{Giảm (\\%)}\\\\\n\\midrule\n';
  const short = { S1: 'S1: tải một trang', S2: 'S2: chuyển 2 tab, 20 vòng', S3: 'S3: SPA 10 bước, thêm 5 lần cùng URL', S4: 'S4: đổi tiêu điểm cửa sổ 30 lần' };
  for (const s of sc) tb += `${short[s.id]} & ${s.events} & ${s.postsOriginal} & ${s.postsNoDedupe} & ${pct(s.reductionPercent)}\\\\\n`;
  tb += '\\bottomrule\n\\end{tabularx}\n';
  w('gen-5-ablation-table.tex', tb);
}

// ---------- E2: trước/sau vá ----------
{
  const b = R('service-worker-v1.0.0.json'), p = R('service-worker-tests.json');
  const names = { U: 'U: bộ lọc URL', C: 'C: cổng native', A: 'A: tab \\code{active}', X: 'X: lược đồ ngoài danh sách đen', D: 'D: khử trùng theo tab', W: 'W: cửa sổ, khởi động', B: 'B: không gian tên trình duyệt', N: 'N: \\code{webNavigation}', E: 'E: đăng ký sự kiện' };
  const order = ['U', 'C', 'A', 'X', 'D', 'W', 'B', 'N', 'E'];
  const cnt = (res) => { const g = {}; for (const c of res.cases) { g[c.group] = g[c.group] || { n: 0, ok: 0 }; g[c.group].n++; if (c.pass) g[c.group].ok++; } return g; };
  const gb = cnt(b), gp = cnt(p);
  let t = '\\begin{tabular}{@{}lrrrr@{}}\n\\toprule\n\\textbf{Nhóm} & \\textbf{Số ca v1.0.0} & \\textbf{Đạt} & \\textbf{Số ca sau sửa} & \\textbf{Đạt}\\\\\n\\midrule\n';
  for (const k of order) t += `${names[k]} & ${gb[k].n} & ${gb[k].ok} & ${gp[k].n} & ${gp[k].ok}\\\\\n`;
  t += `\\midrule\n\\textbf{Tổng} & ${b.total} & ${b.passed} & ${p.total} & ${p.passed}\\\\\n\\bottomrule\n\\end{tabular}\n`;
  w('gen-5-patch-table.tex', t);
}

// ---------- E3: đường độ trễ theo kích thước ----------
{
  const n = R('native-host-payload.json');
  const S = n.sizeLatencyMs;
  const W = 11.6, H = 5.2, ymax = 25;
  const lo = 2, hi = 6.35; // log10 bytes: 100 .. ~1.26e6
  const X = (b) => (Math.log10(b) - lo) / (hi - lo) * W;
  const Y = (v) => v / ymax * H;
  let t = '\\begin{tikzpicture}[x=1cm,y=1cm]\n';
  for (const v of [0, 5, 10, 15, 20, 25]) {
    t += `\\draw[gray!40](0,${f2(Y(v), 3)})--(${W},${f2(Y(v), 3)});\\node[left,font=\\small]at(0,${f2(Y(v), 3)}){${v}};\n`;
  }
  const ticks = [[100, '100 B'], [1000, '1 KiB'], [10000, '10 KB'], [100000, '100 KB'], [1000000, '1 MB']];
  // dùng nhãn thập phân gần đúng chỉ cho trục: 10^2..10^6 byte
  const tk = [[1e2, '$10^2$'], [1e3, '$10^3$'], [1e4, '$10^4$'], [1e5, '$10^5$'], [1e6, '$10^6$']];
  for (const [b, l] of tk) t += `\\draw(${f2(X(b), 3)},0)--(${f2(X(b), 3)},-0.1);\\node[below,font=\\small]at(${f2(X(b), 3)},-0.1){${l}};\n`;
  t += `\\draw[thick](0,0)--(${W},0);\\draw[thick](0,0)--(0,${H});\n`;
  t += `\\node[font=\\small] at (${W / 2},-1.05){Kích thước \\code{url} (byte, thang logarit)};\n`;
  t += `\\node[rotate=90,font=\\small] at (-1.05,${H / 2}){Độ trễ khứ hồi (ms)};\n`;
  // giới hạn 1 MiB
  const lim = X(1048576);
  t += `\\draw[dashed,thick](${f2(lim, 3)},0)--(${f2(lim, 3)},${H});\\node[font=\\footnotesize,rotate=90,inner sep=1pt]at(${f2(lim + 0.3, 3)},${f2(H*0.55,2)}){giới hạn 1 MiB};\n`;
  const pl = (key, style, mark) => {
    t += `\\draw[${style}] ` + S.map(s => `(${f2(X(s.urlBytes), 3)},${f2(Y(s[key]), 3)})`).join(' -- ') + ';\n';
    for (const s of S) t += `${mark(f2(X(s.urlBytes), 3), f2(Y(s[key]), 3))}\n`;
  };
  pl('median', 'thick,blue!45!black', (x, y) => `\\fill[blue!45!black](${x},${y})circle(0.075);`);
  pl('p95', 'thick,red!65!black,dashed', (x, y) => `\\draw[red!65!black,fill=white](${x},${y})++(-0.07,-0.07)rectangle++(0.14,0.14);`);
  // nhãn các điểm median ở hai đầu và p95 điểm cuối
  const first = S[0], last = S[S.length - 1];
  t += `\\node[anchor=north east,font=\\footnotesize,blue!45!black,inner sep=1pt]at(${f2(X(last.urlBytes) - 0.05, 3)},${f2(Y(last.median) - 0.14, 3)}){${f2(last.median, 1).replace('.', ',')}};\n`;
  t += `\\node[anchor=south east,font=\\footnotesize,red!65!black,inner sep=1pt]at(${f2(X(last.urlBytes) - 0.2, 3)},${f2(Y(last.p95) + 0.05, 3)}){${f2(last.p95, 1).replace('.', ',')}};\n`;
  t += `\\node[anchor=south west,font=\\footnotesize,blue!45!black,inner sep=1pt]at(${f2(X(first.urlBytes) + 0.1, 3)},${f2(Y(first.median) + 0.3, 3)}){${f2(first.median, 2).replace('.', ',')}};\n`;
  t += `\\begin{scope}[shift={(0.4,${H - 0.3})}]\n`;
  t += '\\draw[thick,blue!45!black](0,0)--(0.7,0);\\fill[blue!45!black](0.35,0)circle(0.075);\\node[right,font=\\small]at(0.8,0){Trung vị};\n';
  t += '\\draw[thick,red!65!black,dashed](0,-0.5)--(0.7,-0.5);\\draw[red!65!black,fill=white](0.28,-0.57)rectangle(0.42,-0.43);\\node[right,font=\\small]at(0.8,-0.5){p95};\n';
  t += '\\end{scope}\n\\end{tikzpicture}\n';
  w('gen-5-payload-chart.tex', t);

  let tb = '\\begin{tabular}{@{}rrrrrr@{}}\n\\toprule\n\\textbf{\\code{url} (B)} & \\textbf{JSON (B)} & \\textbf{n} & \\textbf{Trung vị (ms)} & \\textbf{p95 (ms)} & \\textbf{Lớn nhất (ms)}\\\\\n\\midrule\n';
  for (const s of S) tb += `\\num{${s.urlBytes}} & \\num{${s.payloadBytes}} & ${s.n} & ${num(s.median, 2)} & ${num(s.p95, 2)} & ${num(s.max, 2)}\\\\\n`;
  tb += '\\bottomrule\n\\end{tabular}\n';
  w('gen-5-payload-table.tex', tb);

  const bs = n.burst;
  const mm = (a, k) => [Math.min(...a.map(r => r[k])), Math.max(...a.map(r => r[k]))];
  const row = (lab, a) => { const [l, h] = mm(a, 'messagesPerSecond'); const [ml, mh] = mm(a, 'meanMsPerMessage'); return `${lab} & \\num{${Math.round(l)}}--\\num{${Math.round(h)}} & ${num(ml, 2)}--${num(mh, 2)} & ${a.every(r => r.framesTotal === 1200 && r.strayStdoutBytes === 0) ? 'đủ 1200, 0 B' : 'bất thường'}\\\\\n`; };
  let bt = '\\begin{tabular}{@{}lccc@{}}\n\\toprule\n\\textbf{Chế độ} & \\textbf{Thông điệp/s} & \\textbf{ms/thông điệp} & \\textbf{Khung nhận; byte rác}\\\\\n\\midrule\n';
  bt += row('Tuần tự', bs.sequential) + row('Đẩy liên tiếp', bs.pipelined);
  bt += '\\bottomrule\n\\end{tabular}\n';
  w('gen-5-burst-table.tex', bt);
}

// ---------- Ma trận kiểm thử: cột chồng ngang ----------
{
  const b = R('service-worker-v1.0.0.json'), nh = R('native-host-v1.0.0.json');
  const sw = ['U', 'C', 'A', 'X', 'D', 'W', 'B', 'N', 'E'];
  const lab = { U: 'U bộ lọc URL', C: 'C cổng native', A: 'A tab \\code{active}', X: 'X lược đồ ngoài danh sách đen', D: 'D khử trùng', W: 'W cửa sổ, khởi động', B: 'B không gian tên', N: 'N \\code{webNavigation}', E: 'E đăng ký sự kiện' };
  const rows = sw.map(k => { const cs = b.cases.filter(c => c.group === k); return [lab[k], cs.filter(c => c.pass).length, cs.filter(c => !c.pass).length]; });
  const num_ = (c) => +c.Id.slice(3);
  const topics = [['NH-01..11 hợp lệ, giá trị', 1, 11], ['NH-12..18 biên khung', 12, 18], ['NH-19..24 nhiều thông điệp, Unicode', 19, 24], ['NH-25..28 lỗi pipe', 25, 28]];
  const rows2 = topics.map(([l, a, z]) => { const cs = nh.cases.filter(c => num_(c) >= a && num_(c) <= z); return [l, cs.filter(c => c.Pass).length, cs.filter(c => !c.Pass).length]; });
  const unit = 0.42, rh = 0.62, x0 = 5.6;
  const all = [...rows, null, ...rows2];
  let t = '\\begin{tikzpicture}[x=1cm,y=1cm]\n';
  const total = all.length;
  let y = 0;
  all.forEach((r, i) => {
    y = -i * rh;
    if (r === null) { t += `\\draw[gray,dashed](-0.2,${f2(y + rh / 2, 2)})--(${f2(x0 + 18 * unit + 0.3, 2)},${f2(y + rh / 2, 2)});\n`; return; }
    const [l, ok, bad] = r;
    t += `\\node[left,font=\\footnotesize,align=right]at(${x0 - 0.1},${f2(y, 2)}){${l}};\n`;
    t += `\\draw[fill=blue!45!black!45](${x0},${f2(y - 0.22, 2)})rectangle(${f2(x0 + ok * unit, 2)},${f2(y + 0.22, 2)});\n`;
    t += `\\node[font=\\footnotesize]at(${f2(x0 + ok * unit / 2, 2)},${f2(y, 2)}){${ok}};\n`;
    if (bad > 0) {
      t += `\\draw[fill=red!65!black!70](${f2(x0 + ok * unit, 2)},${f2(y - 0.22, 2)})rectangle(${f2(x0 + (ok + bad) * unit, 2)},${f2(y + 0.22, 2)});\n`;
      t += `\\node[font=\\footnotesize,white]at(${f2(x0 + (ok + bad / 2) * unit, 2)},${f2(y, 2)}){${bad}};\n`;
    }
  });
  const yb = -(total - 1) * rh - 0.45;
  for (const v of [0, 5, 10, 15]) t += `\\draw(${f2(x0 + v * unit, 2)},${f2(yb, 2)})--(${f2(x0 + v * unit, 2)},${f2(yb - 0.1, 2)});\\node[below,font=\\footnotesize]at(${f2(x0 + v * unit, 2)},${f2(yb - 0.1, 2)}){${v}};\n`;
  t += `\\draw[thick](${x0},${f2(yb, 2)})--(${f2(x0 + 18 * unit, 2)},${f2(yb, 2)});\\draw[thick](${x0},0.4)--(${x0},${f2(yb, 2)});\n`;
  t += `\\node[font=\\footnotesize]at(${f2(x0 + 9 * unit, 2)},${f2(yb - 0.85, 2)}){Số ca kiểm thử};\n`;
  t += `\\begin{scope}[shift={(${f2(x0 + 8.0 * unit, 2)},0.9)}]\n\\draw[fill=blue!45!black!45](0,0)rectangle(0.3,0.25);\\node[right,font=\\footnotesize]at(0.35,0.125){Đạt};\n\\draw[fill=red!65!black!70](1.7,0)rectangle(2.0,0.25);\\node[right,font=\\footnotesize]at(2.05,0.125){Không đạt};\n\\end{scope}\n`;
  t += '\\end{tikzpicture}\n';
  const swTot = rows.reduce((a, r) => a + r[1] + r[2], 0), swBad = rows.reduce((a, r) => a + r[2], 0);
  const nhTot = rows2.reduce((a, r) => a + r[1] + r[2], 0), nhBad = rows2.reduce((a, r) => a + r[2], 0);
  console.log('SW', swTot, swBad, 'NH', nhTot, nhBad, rows2.map(r => r[1] + r[2]).join(','));
}

// ---------- Danh sách đen và danh sách trắng ----------
{
  const c = R('filter-compare.json');
  const show = (inp) => {
    if (inp === 'null' || inp === 'undefined' || /^\d+$/.test(inp)) return `\\code{${inp}}`;
    if (inp === '""') return '\\code{""} (rỗng)';
    return `\\codebr{${inp.replace(/^"|"$/g, '')}}`;
  };
  let t = '\\begin{tabularx}{\\textwidth}{@{}lXcc@{}}\n\\toprule\n\\textbf{Ca} & \\textbf{Giá trị đầu vào} & \\textbf{Danh sách đen} & \\textbf{Danh sách trắng}\\\\\n\\midrule\n';
  for (const r of c.rows) {
    if (r.id === 'SW-X01') t += '\\midrule\n';
    t += `${r.id.replace('SW-', '')} & ${show(r.input)} & ${r.blacklistSends ? 'gửi' : 'không'} & ${r.whitelistSends ? 'gửi' : 'không'}\\\\\n`;
  }
  t += `\\midrule\n\\multicolumn{2}{@{}l}{\\textbf{Số giá trị được gửi (trên ${c.total})}} & \\textbf{${c.blacklistSendCount}} & \\textbf{${c.whitelistSendCount}}\\\\\n\\bottomrule\n\\end{tabularx}\n`;
  w('gen-5-filter-table.tex', t);
}
console.log('ok');
