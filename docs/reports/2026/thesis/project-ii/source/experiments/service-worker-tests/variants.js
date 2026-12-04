'use strict';
// Sinh hai biến thể của service_worker.js từ bản gốc bằng thay thế chuỗi (không sửa cây mã).
//  - noDedupe: bỏ khối khử trùng theo tab (ablation, thực nghiệm E1)
//  - original: bản đã phát hành v1.0.0 (đóng băng); fixed: cây mã hiện tại sau khi sửa (bản vá SW-C05/SW-C09, khử trùng theo lần gửi gần nhất, focusLost)
// CLI: node variants.js <thư-mục-đích>  -> ghi service_worker.nodedupe.js và service_worker.patched.js
const fs = require('fs');
const path = require('path');
const { SW_SRC: TREE_SRC } = require('./harness');
// Bản gốc đã phát hành (v1.0.0) được đóng băng ở experiments/baseline/ để các thực nghiệm E1, S1 tái lập được
// sau khi cây mã module/hakiextendsion được sửa.
const SW_SRC = fs.readFileSync(path.resolve(__dirname, '../baseline/service_worker.v1.0.0.js'), 'utf8');

function rep(src, a, b) { if (!src.includes(a)) throw new Error('Không tìm thấy đoạn cần thay:\n' + a); return src.replace(a, b); }

const DEDUPE = `  const previousUrl = lastSentUrlByTab.get(tab.id);
  if (previousUrl === tab.url) {
    return;
  }

`;
const noDedupe = () => rep(SW_SRC, DEDUPE, '');
const original = () => SW_SRC;
const fixed = () => TREE_SRC;
module.exports = { noDedupe, original, fixed };
if (require.main === module) {
  const dir = path.resolve(process.argv[2] || '.');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'service_worker.nodedupe.js'), noDedupe(), 'utf8');
  console.log('đã ghi biến thể noDedupe vào', dir);
}
