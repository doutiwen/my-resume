// 浏览器侧下载封装：只负责 Blob、对象 URL 与触发下载，ZIP 结构由 zip.js 生成
import { buildZip, collectEntries } from './zip.js';

/**
 * 把当前项目打包为 ZIP 并触发下载
 * @param {object} project composeProject 的结果
 * @returns {Promise<{name: string, bytes: number, files: number}>}
 */
export async function downloadProject(project) {
  const entries = collectEntries(project);
  const bytes = await buildZip(entries);

  const blob = new Blob([bytes], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const fileName = `${project.displayName || 'my-app'}.zip`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  // 触发下载后尽快释放对象 URL，避免内存常驻
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { name: fileName, bytes: bytes.length, files: project.nodes.length };
}
