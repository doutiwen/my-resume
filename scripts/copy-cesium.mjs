/**
 * 把 Cesium 的运行时静态资源复制到 public/cesium。
 * 地球模式只在用户切换时才动态加载这些文件，避免首屏引入 6MB 的 Cesium.js。
 */
import { access, cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const SOURCE = 'node_modules/cesium/Build/Cesium';
const TARGET = 'public/cesium';
const ITEMS = ['Cesium.js', 'Assets', 'Workers', 'Widgets', 'ThirdParty'];

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

if (!(await exists(SOURCE))) {
  console.warn('[cesium] 未找到 node_modules/cesium，跳过资源复制');
  process.exit(0);
}

await mkdir(TARGET, { recursive: true });
for (const item of ITEMS) {
  const from = join(SOURCE, item);
  if (!(await exists(from))) continue;
  await cp(from, join(TARGET, item), { recursive: true, force: true });
}
console.log('[cesium] 静态资源已同步到 public/cesium');
