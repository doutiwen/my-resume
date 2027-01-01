import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeResume } from '../src/pages/txtResume/common/pipeline/normalizeResume.js';
import { buildWorldLayout } from '../src/pages/txtResume/common/pipeline/buildWorldLayout.js';
import { bakeResumeBoards } from './resume-world/index.js';

const VIRTUAL_ID = 'virtual:resume-world';
const RESOLVED_ID = '\0virtual:resume-world';

function toModuleSource(data) {
  return [
    `export const resume = ${JSON.stringify(data.resume)};`,
    `export const world = ${JSON.stringify(data.world)};`,
    'export default { resume, world };',
  ].join('\n');
}

function writeGeneratedFiles({ generatedDir, resume, world }) {
  fs.mkdirSync(generatedDir, { recursive: true });
  fs.writeFileSync(
    join(generatedDir, 'world.json'),
    JSON.stringify({ resume, world }, null, 2),
  );

  const boards = world.assets?.boards ?? {};
  const imports = [];
  const entries = [];
  Object.values(boards).forEach((meta, index) => {
    const varName = `asset${index}`;
    imports.push(`import ${varName} from './assets/${meta.file}';`);
    entries.push(`  ${JSON.stringify(meta.file)}: ${varName},`);
  });
  fs.writeFileSync(
    join(generatedDir, 'assets.js'),
    `${imports.join('\n')}\n\nexport const assetUrls = {\n${entries.join('\n')}\n};\n`,
  );
}

/**
 * 简历内容预生成插件
 *
 * dev 启动与 build 开始时读取页面根目录 resume.config.js：
 * 1. 转换成渲染模型、生成纯布局清单；
 * 2. 把全部牌面文字烘焙成静态 PNG（@napi-rs/canvas）；
 * 3. 写出 src/generated/txtResume/（world.json + assets.js + assets/*.png），
 *    并通过 virtual:resume-world 提供给运行时；改配置后 dev 自动重新生成并整页刷新。
 */
export default function resumeWorld() {
  let configPath = '';
  let generatedDir = '';
  let cache = null;
  let importVersion = 0;

  const generate = async () => {
    importVersion += 1;
    // 带版本参数绕过 Node 的 ESM 模块缓存，保证 dev 改配置后拿到新内容
    const configUrl = `${pathToFileURL(configPath).href}?v=${importVersion}`;
    const mod = await import(configUrl);
    const raw = mod.default ?? mod.resume ?? mod.config ?? null;

    const resume = normalizeResume(raw);
    const baseWorld = buildWorldLayout(resume);

    const assetsDir = join(generatedDir, 'assets');
    fs.rmSync(assetsDir, { recursive: true, force: true });
    fs.mkdirSync(assetsDir, { recursive: true });
    const { boards, capability } = bakeResumeBoards({
      resume,
      world: baseWorld,
      assetsDir,
    });
    const world = { ...baseWorld, assets: { boards }, interactions: { capability } };

    writeGeneratedFiles({ generatedDir, resume, world });
    cache = { resume, world };
    return cache;
  };

  return {
    name: 'resume-world',
    enforce: 'pre',

    configResolved(config) {
      configPath = resolve(config.root, 'src/pages/txtResume/resume.config.js');
      generatedDir = resolve(config.root, 'src/generated/txtResume');
    },

    async buildStart() {
      this.addWatchFile?.(configPath);
      try {
        await generate();
      } catch (error) {
        this.error(error);
      }
    },

    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
      return null;
    },

    async load(id) {
      if (id !== RESOLVED_ID) return null;
      if (!cache) await generate();
      return toModuleSource(cache);
    },

    configureServer(server) {
      const onConfigChange = async (file) => {
        if (resolve(file) !== configPath) return;
        cache = null;
        try {
          await generate();
        } catch (error) {
          console.error('[resume-world] 配置重新生成失败：', error.message);
        }

        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        const assetsFile = join(generatedDir, 'assets.js');
        const assetModules = server.moduleGraph.getModulesByFile(assetsFile);
        assetModules?.forEach((item) => server.moduleGraph.invalidateModule(item));
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('change', onConfigChange);
      server.watcher.on('add', onConfigChange);
    },

    generateBundle() {
      if (!cache) return;
      // 把固化后的内容模型与布局清单一并输出到构建产物，便于检查与排查
      this.emitFile({
        type: 'asset',
        fileName: 'resume-world.json',
        source: JSON.stringify({ resume: cache.resume, world: cache.world }, null, 2),
      });
    },
  };
}
