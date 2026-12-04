'use strict';
// Đối chiếu bộ lọc danh sách đen (mã gốc, kết quả đo ở nhóm SW-U và SW-X) với một bộ lọc danh sách trắng giả định
// (chỉ cho http:// và https://, không phân biệt hoa thường). Danh sách đen lấy từ kết quả chạy thật
// results/service-worker-tests.json; danh sách trắng chỉ là phép kiểm tra tiền tố trên cùng 23 giá trị đầu vào,
// không phải mã phát hành.
// Chạy: node service-worker-tests/filter-compare.js  ->  results/filter-compare.json
const fs = require('fs');
const path = require('path');
const base = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'results', 'service-worker-tests.json'), 'utf8'));
const whitelist = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
const rows = base.cases.filter(c => c.group === 'U' || c.group === 'X').map(c => {
  const input = c.input === 'undefined' ? undefined : JSON.parse(c.input);
  const blacklistSends = c.actual.startsWith('gửi');
  const whitelistSends = whitelist(input);
  return { id: c.id, input: c.input, blacklistSends, whitelistSends, differ: blacklistSends !== whitelistSends };
});
const out = {
  experiment: 'filter compare (blacklist đo thật vs whitelist http/https tính trên cùng đầu vào)',
  runAt: new Date().toISOString(), node: process.version,
  note: 'Cột blacklist lấy từ trường actual của service-worker-tests.json; cột whitelist là phép kiểm tra tiền tố, không phải mã phát hành.',
  total: rows.length,
  blacklistSendCount: rows.filter(r => r.blacklistSends).length,
  whitelistSendCount: rows.filter(r => r.whitelistSends).length,
  differing: rows.filter(r => r.differ).map(r => r.id),
  rows,
};
fs.writeFileSync(path.join(__dirname, '..', 'results', 'filter-compare.json'), JSON.stringify(out, null, 2), 'utf8');
console.log(out.total, out.blacklistSendCount, out.whitelistSendCount, out.differing.join(','));
