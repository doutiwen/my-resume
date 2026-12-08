// 脚手架生成结果校验脚本
// 用法：
//   node scripts/verify-scaffold.mjs              结构、依赖与引用闭合校验
//   node scripts/verify-scaffold.mjs --zip        额外校验 ZIP 打包后能逐文件解回
//   node scripts/verify-scaffold.mjs --build      额外执行真实安装与构建（需要网络）
//   node scripts/verify-scaffold.mjs --build=vue-admin  只对指定预设做构建抽检
// 说明：脚本与页面共用同一套生成器，不存在第二套实现。
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { composeProject } from '../src/pages/scaffold/common/core/index.js';
import { PRESETS } from '../src/pages/scaffold/common/presets.js';
import { buildZip, collectEntries, crc32 } from '../src/pages/scaffold/common/utils/zip.js';

const args = process.argv.slice(2);
const buildArg = args.find((arg) => arg === '--build' || arg.startsWith('--build='));
const buildTargets = buildArg
  ? buildArg.includes('=')
    ? buildArg.split('=')[1].split(',').filter(Boolean)
    : []
  : null;
// 构建抽检时可临时覆盖包管理器（例如本机没有 pnpm 时用 npm 验证产物）
const pmArg = args.find((arg) => arg.startsWith('--pm='));
const overridePm = pmArg ? pmArg.split('=')[1] : null;
// ZIP 校验：把打包结果解回来，逐文件比对内容
const zipCheck = args.includes('--zip');

const CODE_LANGS = new Set(['ts', 'tsx', 'js', 'jsx', 'vue']);
const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.vue', '.json', '.css', '.scss', '.svg'];

function normalize(target) {
  const segments = [];
  target.split('/').forEach((segment) => {
    if (!segment || segment === '.') return;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  });
  return segments.join('/');
}

function collectImports(content) {
  const text = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const result = new Set();
  const patterns = [
    /(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  patterns.forEach((pattern) => {
    let match = pattern.exec(text);
    while (match) {
      result.add(match[1]);
      match = pattern.exec(text);
    }
  });
  return [...result];
}

function packageNameOf(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

function verifyPreset(preset) {
  const selections = overridePm ? { ...preset.selections, packageManager: overridePm } : preset.selections;
  const project = composeProject(selections);
  const problems = [];

  const errorChecks = project.checks.filter((check) => check.level === 'error');
  errorChecks.forEach((check) => problems.push(`[自检] ${check.message}`));

  // package.json 必须可解析且包含 dev/build
  const pkgNode = project.nodes.find((node) => node.path.endsWith('package.json'));
  if (!pkgNode) {
    problems.push('[清单] 缺少 package.json');
  } else {
    try {
      const pkg = JSON.parse(pkgNode.content);
      ['dev', 'build'].forEach((name) => {
        if (!pkg.scripts || !pkg.scripts[name]) problems.push(`[清单] package.json 缺少 ${name} 脚本`);
      });
    } catch (error) {
      problems.push(`[清单] package.json 不是合法 JSON：${error.message}`);
    }
  }

  // 所有 JSON 文件必须可解析
  project.nodes.forEach((node) => {
    if (node.lang === 'json') {
      try {
        JSON.parse(node.content);
      } catch (error) {
        problems.push(`[JSON] ${node.path} 解析失败：${error.message}`);
      }
    }
  });

  // 相对 import 必须能在生成的文件集合里找到
  const paths = new Set(project.nodes.map((node) => node.path));
  project.nodes.forEach((node) => {
    if (!CODE_LANGS.has(node.lang)) return;
    collectImports(node.content).forEach((specifier) => {
      if (!specifier.startsWith('.')) return;
      const base = node.path.split('/').slice(0, -1).join('/');
      const target = normalize(`${base}/${specifier}`);
      const resolved = EXTENSIONS.some(
        (ext) => paths.has(`${target}${ext}`) || paths.has(`${target}/index${ext}`),
      );
      if (!resolved) problems.push(`[引用] ${node.path} 找不到 ${specifier}`);
    });
  });

  // 入口与路由文件必须存在
  if (!paths.has(project.ctx.entryPath)) {
    problems.push(`[入口] 缺少 ${project.ctx.entryPath}`);
  }
  if (project.ctx.hasRouter && !paths.has(project.ctx.routerPath)) {
    problems.push(`[路由] 缺少 ${project.ctx.routerPath}`);
  }

  return { project, problems };
}

function writeProject(project, targetDir) {
  rmSync(targetDir, { recursive: true, force: true });
  project.nodes.forEach((node) => {
    const filePath = path.join(targetDir, node.path);
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, node.content, 'utf8');
  });
}

function runBuild(project, targetDir) {
  const pm = project.selections.packageManager;
  const install = spawnSync(pm, ['install'], { cwd: targetDir, stdio: 'inherit', shell: true });
  if (install.status !== 0) return false;
  const build = spawnSync(pm, ['run', 'build'], { cwd: targetDir, stdio: 'inherit', shell: true });
  return build.status === 0;
}

// 读取 ZIP 中央目录：只依赖 Node 内置 zlib，用来验证打包结果能被真实解开
function readZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let index = bytes.length - 22; index >= 0; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new Error('找不到 EOCD');

  const count = view.getUint16(eocd + 10, true);
  let pointer = view.getUint32(eocd + 16, true);
  const entries = [];
  const decoder = new TextDecoder();

  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(pointer, true) !== 0x02014b50) throw new Error('中央目录签名错误');
    const method = view.getUint16(pointer + 10, true);
    const crc = view.getUint32(pointer + 16, true);
    const compressedSize = view.getUint32(pointer + 20, true);
    const size = view.getUint32(pointer + 24, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const localOffset = view.getUint32(pointer + 42, true);

    const name = decoder.decode(bytes.slice(pointer + 46, pointer + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = bytes.slice(dataStart, dataStart + compressedSize);

    entries.push({ name, method, crc, compressedSize, size, data });
    pointer += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

function decodeZipEntry(entry) {
  const raw = entry.method === 8
    ? new Uint8Array(inflateRawSync(Buffer.from(entry.data)))
    : entry.data;
  return new TextDecoder().decode(raw);
}

async function verifyZip(project) {
  const root = project.displayName || 'my-app';
  const bytes = await buildZip(collectEntries(project), { compress: true });
  const parsed = readZipEntries(bytes);
  const problems = [];

  const files = parsed.filter((entry) => !entry.name.endsWith('/'));
  const expected = project.nodes.filter((node) => node.type !== 'dir');
  if (files.length !== expected.length) {
    problems.push(`[ZIP] 文件数量不一致：期望 ${expected.length}，实际 ${files.length}`);
  }

  const entryMap = new Map(files.map((entry) => [entry.name, entry]));
  expected.forEach((node) => {
    const name = `${root}/${node.path}`;
    const entry = entryMap.get(name);
    if (!entry) {
      problems.push(`[ZIP] 缺少 ${name}`);
      return;
    }
    const content = decodeZipEntry(entry);
    if (content !== node.content) problems.push(`[ZIP] ${name} 内容不一致`);
    if (crc32(new TextEncoder().encode(content)) !== entry.crc) {
      problems.push(`[ZIP] ${name} CRC 校验失败`);
    }
  });

  if (!parsed.some((entry) => entry.name === `${root}/`)) {
    problems.push('[ZIP] 缺少项目根目录条目');
  }

  return { problems, bytes, fileCount: files.length };
}

let failed = 0;

for (const preset of PRESETS) {
  const { project, problems } = verifyPreset(preset);

  let zipSummary = '';
  if (zipCheck) {
    const zip = await verifyZip(project);
    problems.push(...zip.problems);
    if (!zip.problems.length) {
      zipSummary = `  ZIP ${zip.fileCount} 文件 / ${(zip.bytes.length / 1024).toFixed(1)} KB`;
    }
  }

  const errorCount = problems.length;
  const status = errorCount ? 'FAIL' : 'PASS';
  console.log(
    `\n${status}  ${preset.id.padEnd(12)} 文件 ${String(project.stats.files).padStart(3)}  目录 ${String(
      project.stats.dirs,
    ).padStart(2)}  依赖 ${String(project.stats.deps + project.stats.devDeps).padStart(3)}  检查 ${project.checks.length}${zipSummary}`,
  );

  if (errorCount) {
    failed += 1;
    problems.slice(0, 12).forEach((problem) => console.log(`      - ${problem}`));
    if (problems.length > 12) console.log(`      - 其余 ${problems.length - 12} 条省略`);
  }

  const shouldBuild = Array.isArray(buildTargets) && (!buildTargets.length || buildTargets.includes(preset.id));
  if (shouldBuild) {
    const targetDir = path.join(tmpdir(), 'scaffold-verify', preset.id);
    writeProject(project, targetDir);
    console.log(`      写入 ${targetDir}`);
    const ok = runBuild(project, targetDir);
    if (!ok) {
      failed += 1;
      console.log('      ✗ 构建抽检失败');
    } else {
      console.log('      ✓ 构建抽检通过');
    }
  }
}

if (failed) {
  console.error(`\n共 ${failed} 个预设未通过校验`);
  process.exit(1);
}

console.log('\n全部预设通过结构与引用校验');

