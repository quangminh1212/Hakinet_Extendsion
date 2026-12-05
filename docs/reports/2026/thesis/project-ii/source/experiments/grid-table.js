'use strict';
// Chuyển bảng kiểu booktabs (\toprule, \midrule, \bottomrule, @{} ở mép) sang bảng kẻ khung đầy đủ:
// đường dọc giữa mọi cột và hai mép, \hline dưới mọi hàng. Áp dụng cho tabular, tabularx, longtable.
// Chạy lại nhiều lần cho cùng kết quả. Các tập lệnh sinh bảng gọi gridify() trước khi ghi tệp.
// Dùng tay: node experiments/grid-table.js <tệp.tex>...   (sửa tại chỗ)
const fs = require('fs');

function readGroup(s, i) {
  if (s[i] !== '{') throw new Error(`cần '{' tại ${i}: ${s.slice(i, i + 40)}`);
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) return [s.slice(i + 1, j), j + 1];
  }
  throw new Error('ngoặc không cân: ' + s.slice(i, i + 60));
}

function splitCols(spec) {
  const cols = [];
  let pre = '';
  for (let i = 0; i < spec.length;) {
    const ch = spec[i];
    if (/\s|\|/.test(ch)) { i++; continue; }
    if (ch === '@' || ch === '!') {
      const [g, e] = readGroup(spec, i + 1);
      if (g.trim()) throw new Error(`không hỗ trợ ${ch}{${g}}`);
      i = e; continue;
    }
    if (ch === '>') { const [g, e] = readGroup(spec, i + 1); pre += `>{${g}}`; i = e; continue; }
    if (ch === '<') { const [g, e] = readGroup(spec, i + 1); cols[cols.length - 1] += `<{${g}}`; i = e; continue; }
    if (ch === '*') {
      const [n, e1] = readGroup(spec, i + 1);
      const [inner, e2] = readGroup(spec, e1);
      const sub = splitCols(inner);
      for (let k = 0; k < Number(n); k++) sub.forEach((c, x) => cols.push(x === 0 ? pre + c : c));
      pre = ''; i = e2; continue;
    }
    if ('pmbL'.includes(ch)) { const [g, e] = readGroup(spec, i + 1); cols.push(`${pre}${ch}{${g}}`); pre = ''; i = e; continue; }
    if ('lcrX'.includes(ch)) { cols.push(pre + ch); pre = ''; i++; continue; }
    throw new Error(`kiểu cột lạ '${ch}' trong ${spec}`);
  }
  return cols;
}

const gridSpec = spec => '|' + splitCols(spec).join('|') + '|';

// Hàng chú thích của longtable (bắt đầu bằng \caption) và dòng "Bảng \thetable{} (tiếp theo)" đứng ngoài khung.
const outsideFrame = row => /^\s*(\\caption\b|\\multicolumn\{\d+\}\{@\{\}l\}\{\\textit\{Bảng \\thetable)/.test(row.replace(/^(\s*\\(hline|endfirsthead|endhead|endfoot|endlastfoot)\b)+/, ''));
// Giới hạn: không xử lý tabular lồng trong ô; bảng như vậy (vd. nút TikZ) phải sửa tay.

function gridBody(b) {
  b = b.replace(/^[ \t]*\\(addlinespace|midrule|bottomrule)(\[[^\]]*\])?[ \t]*\r?\n/gm, '')
    .replace(/\\addlinespace(\[[^\]]*\])?/g, '')
    .replace(/\\(midrule|bottomrule)(\[[^\]]*\])?/g, '')
    .replace(/\\toprule(\[[^\]]*\])?/g, '\\hline')
    .replace(/\\multicolumn\{(\d+)\}\{@\{\}([lcr])\}/g, (m, n, a, off, s) =>
      outsideFrame(s.slice(off, off + 80)) ? m : `\\multicolumn{${n}}{|${a}|}`);
  let out = '', rowStart = 0, depth = 0;
  for (let j = 0; j < b.length; j++) {
    const ch = b[j];
    if (ch === '%') { const k = b.indexOf('\n', j); j = k < 0 ? b.length : k; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '\\') {
      if (b[j + 1] === '\\' && depth === 0) {
        const row = b.slice(rowStart, j);
        // Giữ nguyên "\\*" (không ngắt trang sau hàng) và "\\[khoảng]" trước khi thêm \hline.
        const opt = /^\*?(\[[^\]]*\])?/.exec(b.slice(j + 2))[0];
        out += row + '\\\\' + opt;
        j += 1 + opt.length;
        rowStart = j + 1;
        if (!outsideFrame(row) && !/^\s*\\(hline|grouprule)\b/.test(b.slice(rowStart))) out += '\\hline';
        continue;
      }
      j++;
    }
  }
  out += b.slice(rowStart);
  // Hàng cuối của longtable có thể không có \\: thêm để có đường viền đáy.
  // Chỉ bỏ khoảng trắng và dòng chú thích nguyên dòng ở cuối; "\%" trong ô không phải chú thích.
  const lines = out.replace(/\s+$/, '').split('\n');
  while (lines.length && /^\s*%/.test(lines[lines.length - 1])) lines.pop();
  const tail = lines.join('\n').replace(/\s+$/, '');
  if (!/\\(hline|grouprule)$/.test(tail)) out = tail + '\\\\\\hline\n';
  return out.replace(/\\hline(\s*\\hline)+/g, '\\hline');
}

function gridify(tex) {
  const re = /\\begin\{(tabularx|tabular|longtable)\}/g;
  let out = '', last = 0, m;
  while ((m = re.exec(tex))) {
    const env = m[1];
    let i = m.index + m[0].length;
    if (env === 'tabularx') i = readGroup(tex, i)[1];
    if (env !== 'tabularx' && tex[i] === '[') i = tex.indexOf(']', i) + 1;
    const [spec, specEnd] = readGroup(tex, i);
    const end = tex.indexOf(`\\end{${env}}`, specEnd);
    if (end < 0) throw new Error(`thiếu \\end{${env}}`);
    out += tex.slice(last, i) + '{' + gridSpec(spec) + '}' + gridBody(tex.slice(specEnd, end));
    last = end;
    re.lastIndex = end;
  }
  return out + tex.slice(last);
}

module.exports = { gridify };

if (require.main === module) {
  for (const f of process.argv.slice(2)) {
    const s = fs.readFileSync(f, 'utf8'), t = gridify(s);
    if (t !== s) fs.writeFileSync(f, t, 'utf8');
    console.log((t !== s ? 'sửa ' : 'giữ ') + f);
  }
}
