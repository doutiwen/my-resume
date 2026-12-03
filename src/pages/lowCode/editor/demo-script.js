// 一键演示：用脚本自动搭页，比 AI 生成稳定，适合录屏与现场演示
import { DOC_VERSION, createId, normalizeNode } from '../core/index.js';
import { createEmptyPage } from '../demo/empty-page';

export function runDemo({ registry, commands, selection, store }, onStep) {
  let cancelled = false;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // 按 manifest 的默认值创建节点
  function createNode(type, props, style) {
    const manifest = registry.get(type);
    return normalizeNode(
      {
        id: createId(),
        type,
        version: DOC_VERSION,
        props: props || {},
        style: style || {},
        events: [],
      },
      manifest,
    );
  }

  async function play() {
    commands.replaceDocument(createEmptyPage(), '演示：清空画布');
    selection.clear();
    onStep?.('清空画布');
    await sleep(420);
    if (cancelled) return;

    const title = createNode(
      'LcText',
      { text: '低代码能力展示台' },
      { fontSize: 28, fontWeight: 700 },
    );
    commands.addNode(store.root.id, 'default', title, -1);
    selection.select(title.id);
    onStep?.('添加标题');
    await sleep(520);
    if (cancelled) return;

    const box = createNode('LcBox', {}, { padding: 20, background: '#f7f8fa', radius: 10 });
    commands.addNode(store.root.id, 'default', box, -1);
    onStep?.('添加容器');
    await sleep(520);
    if (cancelled) return;

    commands.addNode(
      box.id,
      'default',
      createNode(
        'LcText',
        { text: '这一段由演示脚本自动搭建，仍可继续拖拽、改属性、撤销。' },
        { fontSize: 14, color: '#57606a' },
      ),
      -1,
    );
    onStep?.('向容器添加说明文本');
    await sleep(520);
    if (cancelled) return;

    // 按钮绑定动作：点击改写标题
    const button = createNode('LcButton', { text: '改标题', variant: 'primary' }, {});
    button.events = [
      {
        on: 'click',
        actions: [{ type: 'setProps', target: title.id, payload: { text: '标题被按钮改写' } }],
      },
    ];
    commands.addNode(box.id, 'default', button, -1);
    selection.select(button.id);
    onStep?.('添加按钮并绑定动作');
  }

  play();
  return () => {
    cancelled = true;
  };
}
