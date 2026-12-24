// 内核性能基准（第一层：可自动跑、防回归）
// 目的：把低代码内核的五条热路径量化成固定指标，跟着 npm test 一起跑，
//       任何一次改动把其中一条拖慢一个数量级，都会在这里被拦下。
//
// 阈值策略：
// - 结构指标（更新粒度）用精确断言——"改一个属性只通知一个节点"是硬约定；
// - 耗时指标只设"数量级"阈值（约为实测值的 20~50 倍），因为绝对值受机器影响，
//   这里要抓的是 O(n²) 之类的退化，而不是几微秒的抖动。
import { describe, expect, it } from 'vitest';
import { DocumentStore } from '../../core/document';
import { perf } from '../../core/perf';
import { findNode, walk } from '../../core/tree';
import { evaluate, resolveTemplate } from '../../core/expression';
import { dispatchAction } from '../../core/action';
import { buildPublishCheck } from '../publish-check';
import { generateRunnableHtml } from '../codegen';
import pageManifest from '../../widgets/builtin/lc-page/manifest';
import boxManifest from '../../widgets/builtin/lc-box/manifest';
import textManifest from '../../widgets/builtin/lc-text/manifest';

const registry = {
  get: (type) => [pageManifest, boxManifest, textManifest].find((item) => item.type === type) || null,
};

// 构造一份规模可控的文档：groups 个容器，每个容器 items 个文本节点
function buildDoc(groups = 40, items = 5) {
  const children = [];
  for (let g = 1; g <= groups; g += 1) {
    const boxChildren = [];
    for (let t = 1; t <= items; t += 1) {
      boxChildren.push({
        id: `g${g}t${t}`,
        type: 'LcText',
        version: 1,
        props: { text: `第 ${g}-${t} 行` },
        style: { fontSize: 14 },
        events: [],
      });
    }
    children.push({
      id: `g${g}`,
      type: 'LcBox',
      version: 1,
      props: {},
      style: { padding: 4 },
      events: [],
      slots: { default: boxChildren },
    });
  }
  return {
    id: 'root',
    type: 'LcPage',
    version: 1,
    props: { title: '基准页面' },
    style: { padding: 16 },
    events: [],
    slots: { default: children },
  };
}

const now = () => performance.now();

// 先跑一次预热（JIT 编译、模块懒加载），再计时，避免把首次开销算进指标
function measureOnce(fn) {
  fn();
  const started = now();
  fn();
  return now() - started;
}

describe('内核性能基准', () => {
  const doc = buildDoc();
  const nodeCount = 1 + doc.slots.default.length * 6; // 根 + 每组 1 个容器 + 5 个文本
  const report = [];

  it('更新粒度：改一个属性只通知一个节点', () => {
    const store = new DocumentStore(doc);
    let notified = 0;
    store.subscribe('g20t3', () => {
      notified += 1;
    });

    const affected = store.commit((root) => {
      const target = findNode(root, 'g20t3').node;
      target.props.text = '只改这一处';
      return ['g20t3'];
    });

    expect(affected).toEqual(['g20t3']);
    expect(notified).toBe(1);
    // 批次统计同样只应包含一个 id，性能面板显示的就是这个数
    expect(perf.lastBatchCount).toBe(1);
  });

  it('单节点更新耗时在数量级阈值内', () => {
    const store = new DocumentStore(doc);
    const iterations = 200;
    const perOpMs = measureOnce(() => {
      for (let i = 0; i < iterations; i += 1) {
        store.commit((root) => {
          const target = findNode(root, 'g20t3').node;
          target.props.text = `第 ${i} 次`;
          return ['g20t3'];
        });
      }
    }) / iterations;
    report.push(['单节点更新', `${perOpMs.toFixed(3)} ms/次`, `${nodeCount} 节点`]);
    // 实测约 0.05ms，超过 5ms 说明查找或通知退化了
    expect(perOpMs).toBeLessThan(5);
  });

  it('表达式解析 + 求值耗时在数量级阈值内', () => {
    const source = 'data.list[0].price * count + 1';
    const scope = { data: { list: [{ price: 12 }] }, count: 3 };
    const iterations = 2000;
    const perOpMs = measureOnce(() => {
      for (let i = 0; i < iterations; i += 1) evaluate(source, scope);
    }) / iterations;
    expect(evaluate(source, scope)).toBe(37);
    report.push(['表达式解析+求值', `${perOpMs.toFixed(4)} ms/次`, `2000 次`]);
    // 实测约 0.01ms，超过 0.5ms 基本等于每次都重新走一遍全量解析却更慢
    expect(perOpMs).toBeLessThan(0.5);
  });

  it('发布检查耗时在数量级阈值内', () => {
    let result = null;
    const ms = measureOnce(() => {
      result = buildPublishCheck(doc, registry);
    });
    // 基准文档本身是干净的，检查结论必须是通过
    expect(result.totals.errors).toBe(0);
    report.push(['发布检查', `${ms.toFixed(1)} ms`, `${nodeCount} 节点`]);
    // 实测约 1~2ms，超过 300ms 说明分析器或引用图退化了
    expect(ms).toBeLessThan(300);
  });

  it('导出 HTML 耗时在数量级阈值内', () => {
    const small = buildDoc(20, 5);
    let html = '';
    const ms = measureOnce(() => {
      html = generateRunnableHtml(small, { title: '基准页面' });
    });
    expect(html.length).toBeGreaterThan(1000);
    report.push(['导出 HTML', `${ms.toFixed(1)} ms`, `121 节点`]);
    // 实测约 0.3ms，超过 500ms 说明导出链路退化了
    expect(ms).toBeLessThan(500);
  });

  // 与机器速度无关的复杂度过检查：节点数翻 4 倍，耗时不应翻 8 倍以上
  it('发布检查耗时随节点数近似线性', () => {
    const tiny = buildDoc(10, 5); // 61 节点
    const large = buildDoc(40, 5); // 241 节点
    const bestOf = (target) =>
      Math.min(...Array.from({ length: 5 }, () => measureOnce(() => buildPublishCheck(target, registry))));
    const ratio = bestOf(large) / Math.max(bestOf(tiny), 0.05);
    report.push(['检查扩缩比', `${ratio.toFixed(1)}×`, '4 倍节点']);
    // 线性约 4×，留出 3 倍余量抓超线性退化
    expect(ratio).toBeLessThan(12);
  });

  // 第二层的核心收益：渲染期每个节点都要按 id 取一次快照，
  // 没有索引就是 O(n²)，1201 个节点取一遍会到几百毫秒
  it('整页按 id 取快照保持在毫秒级', () => {
    const big = buildDoc(200, 5); // 1201 节点
    const store = new DocumentStore(big);
    const ids = [];
    walk(store.root, (node) => ids.push(node.id));

    const ms = measureOnce(() => {
      for (const id of ids) store.getSnapshot(id);
    });
    report.push(['整页取快照', `${ms.toFixed(1)} ms`, `${ids.length} 节点`]);
    // 实测约 1~3ms；退化回全树遍历会变成几百毫秒
    expect(ms).toBeLessThan(60);
  });

  // 模板插值是渲染期最频繁的一步：每个文本属性、每次重渲染都要走一遍
  it('模板插值耗时在数量级阈值内', () => {
    const template = '你好 {{ data.name }}，共 {{ count }} 条';
    const scope = { data: { name: '张三' }, count: 12 };
    const iterations = 2000;
    const perOpMs = measureOnce(() => {
      for (let i = 0; i < iterations; i += 1) resolveTemplate(template, scope);
    }) / iterations;
    expect(resolveTemplate(template, scope)).toBe('你好 张三，共 12 条');
    report.push(['模板插值', `${perOpMs.toFixed(4)} ms/次`, '2000 次']);
    expect(perOpMs).toBeLessThan(0.5);
  });

  // 动作派发是交互期的热路径：一次 setProps 要解析参数、定位节点、提交变更
  it('动作派发（改属性）耗时在数量级阈值内', () => {
    const store = new DocumentStore(doc);
    const context = { state: {}, sources: {}, logger: { warn() {}, error() {} } };
    const iterations = 200;
    const perOpMs = measureOnce(() => {
      for (let i = 0; i < iterations; i += 1) {
        dispatchAction(
          { type: 'setProps', target: 'g20t3', payload: { text: `第 ${i} 次` } },
          'g1t1',
          store,
          context,
        );
      }
    }) / iterations;
    expect(store.getNode('g20t3').props.text).toBe(`第 ${iterations - 1} 次`);
    report.push(['动作派发 setProps', `${perOpMs.toFixed(4)} ms/次`, `${nodeCount} 节点`]);
    expect(perOpMs).toBeLessThan(5);
  });

  it('输出本次基准结果', () => {
    const lines = report.map(([name, cost, extra]) => `  ${name.padEnd(8)} ${cost.padStart(12)}  ${extra}`);
    // 控制台留档：跑 npm test 时可直接看到这几项指标
    console.log(`\n内核性能基准（文档 ${nodeCount} 节点）\n${lines.join('\n')}`);
    expect(report).toHaveLength(8);
  });
});
