// 一键演示：用脚本自动搭页并触发关键能力，比 AI 生成稳定，适合录屏与现场演示
import { triggerNodeEvent } from '../core/action';
import { DOC_VERSION, createId, normalizeNode } from '../core/index.js';
import { createEmptyPage } from '../demo/empty-page';

/**
 * 七步演示
 * ① 清空建页 → ② 标题 + 多页容器（顺带改字号看性能）
 * → ③ 第 1 页放表单 → ④ 第 2 页放结果文本（状态 + 数据源）
 * → ⑤ 表单绑定提交：写状态 + 切换页面 → ⑥ 预览态模拟提交，自动跳到结果页
 * → ⑦ 结果页加弹层：按钮打开、弹层关闭都走 setProps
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
    onStep?.('① 清空画布：这次演示「表单提交 → 切换页面」的完整流程');
    await sleep(500);
    if (cancelled) return;

    // ② 标题 + 多页容器；顺手改一次字号，性能面板能看出只更新一个节点
    const title = createNode(
      'LcText',
      { text: '多页表单 · 现场演示' },
      { fontSize: 28, fontWeight: 700 },
    );
    commands.addNode(store.root.id, 'default', title, -1);

    const pages = createNode(
      'LcPages',
      {
        pages: [
          { key: 'page1', title: '填写信息' },
          { key: 'page2', title: '提交结果' },
        ],
        activeKey: 'page1',
        showNav: true,
      },
      { padding: 16, background: '#f7f8fa', radius: 10 },
    );
    commands.addNode(store.root.id, 'default', pages, -1);

    commands.updateStyle(title.id, { fontSize: 32 });
    selection.select(title.id);
    onStep?.('② 搭出标题与多页容器；改字号只重渲染一个节点');
    await sleep(700);
    if (cancelled) return;

    // ③ 第 1 页：表单（校验与提交状态由组件自己维护）
    const form = createNode('LcForm', { submitText: '提交报名' }, {});
    commands.addNode(pages.id, 'page1', form, -1);
    commands.addNode(
      form.id,
      'default',
      createNode(
        'LcFormItem',
        {
          label: '姓名',
          name: 'name',
          control: 'input',
          placeholder: '怎么称呼你',
          required: true,
        },
        {},
      ),
      -1,
    );
    onStep?.('③ 第 1 页放表单：姓名输入 + 提交按钮，必填校验与提交状态都是内置的');
    await sleep(700);
    if (cancelled) return;

    // ④ 第 2 页：结果文本读取页面状态，并引用数据源
    commands.updateProps(pages.id, { activeKey: 'page2' });
    commands.addNode(
      pages.id,
      'page2',
      createNode('LcText', { text: '提交成功：{{ state.name }}' }, { fontSize: 18, fontWeight: 600 }),
      -1,
    );

    const sourceText = createNode(
      'LcText',
      { text: '数据源示例：{{ sources.profile.city }}' },
      { fontSize: 14, color: '#57606a' },
    );
    // 静态数据源承载演示数据；面板里粘贴示例响应即可换成真实接口
    sourceText.data = { kind: 'static', name: 'profile', value: { city: '杭州' } };
    commands.addNode(pages.id, 'page2', sourceText, -1);
    onStep?.('④ 第 2 页读 {{ state.name }} 与 {{ sources.profile.city }}；数据源面板粘贴示例响应就能推断字段');
    await sleep(900);
    if (cancelled) return;

    // ⑤ 给表单绑提交：写入姓名 + 切换到第 2 页
    commands.updateEvents(form.id, [
      {
        on: 'submit',
        actions: [
          { type: 'setState', payload: { name: '{{ event.values.name }}' } },
          { type: 'switchPage', target: pages.id, payload: { page: 'page2' } },
        ],
      },
    ]);
    commands.updateProps(pages.id, { activeKey: 'page1' });
    onStep?.('⑤ 给表单绑 submit：写入 state.name，再用「切换页面」动作跳到第 2 页');
    await sleep(800);
    if (cancelled) return;

    // ⑥ 预览态模拟一次提交：带 values 触发 submit，页面自动切到结果页
    selection.clear();
    setMode?.('preview');
    await sleep(400);
    if (cancelled) return;
    triggerNodeEvent(store.getNode(form.id), 'submit', store, context, null, {
      values: { name: 'Ada' },
    });
    onStep?.('⑥ 自动提交并跳到结果页；点「导出 → 可运行 HTML」即可带走这整套流程');
    await sleep(700);
    if (cancelled) return;

    // ⑦ 弹层动线：结果页放一个「查看详情」按钮与弹层，打开、关闭都是 setProps 动作
    const dialog = createNode('LcDialog', { title: '报名详情', width: 420 }, { padding: 20 });
    commands.addNode(pages.id, 'page2', dialog, -1);
    commands.addNode(
      dialog.id,
      'default',
      createNode('LcText', { text: '姓名：{{ state.name }}' }, { fontSize: 14 }),
      -1,
    );
    // 关闭按钮与遮罩都会触发 close，这里统一交给 setProps 关掉
    commands.updateEvents(dialog.id, [
      {
        on: 'close',
        actions: [{ type: 'setProps', target: dialog.id, payload: { visible: false } }],
      },
    ]);

    const openButton = createNode('LcButton', { text: '查看详情' }, {});
    commands.addNode(pages.id, 'page2', openButton, 0);
    commands.updateEvents(openButton.id, [
      {
        on: 'click',
        actions: [{ type: 'setProps', target: dialog.id, payload: { visible: true } }],
      },
    ]);
    onStep?.('⑦ 加一个弹层：按钮打开、弹层关闭都由 setProps 完成，不写一行状态管理');
    await sleep(700);
    if (cancelled) return;

    // 预览态依次触发打开与关闭，弹层浮在结果页之上
    triggerNodeEvent(store.getNode(openButton.id), 'click', store, context);
    await sleep(700);
    if (cancelled) return;
    triggerNodeEvent(store.getNode(dialog.id), 'close', store, context);
    onStep?.('⑦ 弹层打开再关闭：同一套动作在导出 HTML 里同样生效');
  }

  play();
  return () => {
    cancelled = true;
  };
}
