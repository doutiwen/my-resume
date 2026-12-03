// 一键演示：用脚本自动搭页并触发关键能力，比 AI 生成稳定，适合录屏与现场演示
import { triggerNodeEvent } from '../core/action';
import { DOC_VERSION, createId, normalizeNode } from '../core/index.js';
import { createEmptyPage } from '../demo/empty-page';

/**
 * 六步演示
 * ① 清空建页 → ② 搭骨架 → ③ 改字号看性能计数 → ④ 写入页面状态
 * → ⑤ 容器作用域消息 → ⑥ 提示导出
 */
export function runDemo({ registry, commands, selection, store, context, setMode }, onStep) {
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
    // ① 清空画布，从零开始
    commands.replaceDocument(createEmptyPage(), '演示：清空画布');
    selection.clear();
    setMode?.('edit');
    onStep?.('① 清空画布，重新搭一个页面');
    await sleep(500);
    if (cancelled) return;

    // ② 搭骨架：标题 + 容器 + 说明文本
    const title = createNode(
      'LcText',
      { text: '低代码工作台 · 现场演示' },
      { fontSize: 28, fontWeight: 700 },
    );
    commands.addNode(store.root.id, 'default', title, -1);

    const box = createNode('LcBox', {}, { padding: 20, background: '#f7f8fa', radius: 10 });
    commands.addNode(store.root.id, 'default', box, -1);

    commands.addNode(
      box.id,
      'default',
      createNode(
        'LcText',
        { text: '这一段由演示脚本自动搭建，之后仍可继续拖拽、改属性、撤销。' },
        { fontSize: 14, color: '#57606a' },
      ),
      -1,
    );
    onStep?.('② 搭出骨架：标题、容器、说明文本');
    await sleep(600);
    if (cancelled) return;

    // ③ 只改一个属性，观察工具栏的性能统计
    commands.updateStyle(title.id, { fontSize: 34 });
    selection.select(title.id);
    onStep?.('③ 只改标题字号：右上角「最近更新」应显示 1 个节点');
    await sleep(900);
    if (cancelled) return;

    // ④ 按钮写入页面状态，文本读取 state
    const stateButton = createNode('LcButton', { text: '写入页面状态' }, {});
    stateButton.events = [
      {
        on: 'click',
        actions: [{ type: 'setState', payload: { greeting: '状态已由按钮写入' } }],
      },
    ];
    commands.addNode(box.id, 'default', stateButton, -1);

    const stateText = createNode(
      'LcText',
      { text: "页面状态：{{ state.greeting ?? '（等待按钮写入）' }}" },
      { fontSize: 14, color: '#1677ff' },
    );
    commands.addNode(box.id, 'default', stateText, -1);
    selection.select(stateText.id);
    onStep?.('④ 新增按钮与文本：文本通过 {{ state.greeting }} 读取页面状态');
    await sleep(700);
    if (cancelled) return;

    // ⑤ 容器作用域消息：只有本容器内的节点会响应
    const messageText = createNode(
      'LcText',
      { text: '等待容器消息…' },
      { fontSize: 14, color: '#57606a' },
    );
    messageText.events = [
      {
        on: `message:container:${box.id}:ping`,
        actions: [{ type: 'setProps', payload: { text: '收到容器消息：只有这个容器内的节点会响应' } }],
      },
    ];
    commands.addNode(box.id, 'default', messageText, -1);

    const messageButton = createNode('LcButton', { text: '发送容器消息' }, {});
    messageButton.events = [
      { on: 'click', actions: [{ type: 'emit', payload: { channel: `container:${box.id}:ping` } }] },
    ];
    commands.addNode(box.id, 'default', messageButton, -1);
    onStep?.('⑤ 新增容器消息：按钮只通知当前容器内的节点');
    await sleep(700);
    if (cancelled) return;

    // ⑥ 切到预览并各触发一次，直观看到状态与消息生效
    selection.clear();
    setMode?.('preview');
    await sleep(400);
    if (cancelled) return;
    triggerNodeEvent(store.getNode(stateButton.id), 'click', store, context);
    await sleep(700);
    triggerNodeEvent(store.getNode(messageButton.id), 'click', store, context);
    onStep?.('⑥ 演示完成：点「导出 → 可运行 HTML」即可带走这个页面');
  }

  play();
  return () => {
    cancelled = true;
  };
}
