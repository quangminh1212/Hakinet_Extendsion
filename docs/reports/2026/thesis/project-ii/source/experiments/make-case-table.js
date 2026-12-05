'use strict';
// Sinh bảng liệt kê các ca kiểm thử đã chạy (bản 1.0.0: 57 ca dịch vụ nền + 28 ca Native Messaging Host)
// từ results/*-v1.0.0.json. Chạy từ thư mục source/: node experiments/make-case-table.js
const fs = require('fs');
const path = require('path');
const R = f => JSON.parse(fs.readFileSync(path.resolve(__dirname, 'results', f), 'utf8'));
const esc = s => String(s)
  .replace(/\\/g, '\u0001')
  .replace(/([&%$#_{}])/g, '\\$1')
  .replace(/~/g, '\\textasciitilde{}')
  .replace(/\^/g, '\\textasciicircum{}')
  .replace(/\u0001/g, '\\textbackslash{}')
  .replace(/\u2192/g, '$\\to$');
const sw = R('service-worker-v1.0.0.json').cases;
const nh = R('native-host-v1.0.0.json').cases;
const rows = [];
for (const c of sw) rows.push([c.id, c.goal, c.expected, c.pass]);
for (const c of nh) rows.push([c.Id, c.Goal, c.Expected, c.Pass]);
let t = '{\\scriptsize\\setlength{\\tabcolsep}{3pt}\\setstretch{1.0}\\begin{longtable}{@{}L{1.5cm}L{6.1cm}L{5.3cm}L{1.1cm}@{}}\n';
t += '\\caption{Các ca kiểm thử đã chạy trên bản 1.0.0 (57 ca dịch vụ nền, 28 ca \\nativehost{})}\\label{tab:4-ds-ca}\\\\\n';
t += '\\toprule\n\\textbf{Mã ca} & \\textbf{Nội dung kiểm thử} & \\textbf{Kết quả mong đợi} & \\textbf{Kết quả}\\\\\n\\midrule\n\\endfirsthead\n';
t += '\\multicolumn{4}{@{}l}{\\textit{Bảng \\thetable{} (tiếp theo)}}\\\\\n\\toprule\n\\textbf{Mã ca} & \\textbf{Nội dung kiểm thử} & \\textbf{Kết quả mong đợi} & \\textbf{Kết quả}\\\\\n\\midrule\n\\endhead\n';
t += '\\bottomrule\n\\endfoot\n\\bottomrule\n\\endlastfoot\n';
for (const [id, goal, exp, ok] of rows) t += `\\code{${id}} & ${esc(goal)} & ${esc(exp)} & ${ok ? 'Đạt' : '\\textbf{Không đạt}'}\\\\\n`;
t += '\\end{longtable}}\n';
fs.writeFileSync(path.resolve(__dirname, '..', 'figures', 'gen-4-cases.tex'), require('./grid-table').gridify(t), 'utf8');
console.log('ghi', rows.length, 'ca');
