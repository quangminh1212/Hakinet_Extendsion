'use strict';
// Sinh hai biến thể của service_worker.js từ bản gốc bằng thay thế chuỗi (không sửa cây mã).
//  - noDedupe: bỏ khối khử trùng theo tab (ablation, thực nghiệm E1)
//  - patched : chỉ ghi nhớ URL sau khi postMessage thành công (bản vá SW-C05/SW-C09, thực nghiệm E2)
// CLI: node variants.js <thư-mục-đích>  -> ghi service_worker.nodedupe.js và service_worker.patched.js
const fs = require('fs');
const path = require('path');
const { SW_SRC } = require('./harness');

function rep(src, a, b) { if (!src.includes(a)) throw new Error('Không tìm thấy đoạn cần thay:\n' + a); return src.replace(a, b); }

const DEDUPE = `  const previousUrl = lastSentUrlByTab.get(tab.id);
  if (previousUrl === tab.url) {
    return;
  }

`;
const noDedupe = () => rep(SW_SRC, DEDUPE, '');
const patched = () => {
  let s = rep(SW_SRC, `  lastSentUrlByTab.set(tab.id, tab.url);
  const port = ensureNativePort();`, `  const port = ensureNativePort();`);
  s = rep(s, `      timestamp: Date.now()
    });
  } catch`, `      timestamp: Date.now()
    });
    lastSentUrlByTab.set(tab.id, tab.url);
  } catch`);
  return s;
};
module.exports = { noDedupe, patched };
if (require.main === module) {
  const dir = path.resolve(process.argv[2] || '.');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'service_worker.nodedupe.js'), noDedupe(), 'utf8');
  fs.writeFileSync(path.join(dir, 'service_worker.patched.js'), patched(), 'utf8');
  console.log('đã ghi 2 biến thể vào', dir);
}
