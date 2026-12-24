// 阶段 0 验证：文档校验与归一化
import { beforeAll, describe, expect, it } from 'vitest';
import { CONTROL, DOC_VERSION, GROUP, OP, SECTION } from '../constants';
import { styleToCss } from '../style';
import { defineManifest } from '../manifest';
import { WidgetRegistry } from '../registry';
import { getErrors, normalizeDocument, validateDocument } from '../validate';

let registry;

beforeAll(async () => {
  registry = new WidgetRegistry();
  registry.registerProvider({
    id: 'test',
    sdkVersion: '1.0.0',
    mode: 'local',
    load: async () => [
      defineManifest({
        type: 'LcPage',
        title: '页面',
        group: GROUP.LAYOUT,
        container: { slots: [{ name: 'default' }] },
        propsSchema: [],
        loader: () => Promise.resolve({}),
      }),
      defineManifest({
        type: 'LcText',
        title: '文本',
        group: GROUP.BASE,
        propsSchema: [
          { section: SECTION.PROPS, name: 'text', label: '文本', control: CONTROL.INPUT },
        ],
        defaultProps: () => ({ text: '默认文本' }),
        defaultStyle: () => ({ fontSize: 14 }),
        loader: () => Promise.resolve({}),
      }),
    ],
  });
  await registry.hydrate();
});

// 构造一份合法文档
function makeDocument() {
  return {
    id: 'root',
    type: 'LcPage',
    version: DOC_VERSION,
    props: {},
    style: {},
    events: [],
    slots: {
      default: [
        { id: 't1', type: 'LcText', version: 1, props: { text: '你好' }, style: {}, events: [] },
      ],
    },
  };
}

describe('validateDocument', () => {
  it('合法文档不产生错误', () => {
    expect(getErrors(validateDocument(makeDocument(), registry))).toHaveLength(0);
  });

  it('缺少 id 被拦截', () => {
    const doc = makeDocument();
    delete doc.slots.default[0].id;
    expect(getErrors(validateDocument(doc, registry))[0].message).toContain('id');
  });

  it('id 重复被拦截', () => {
    const doc = makeDocument();
    doc.slots.default.push({ ...doc.slots.default[0] });
    expect(getErrors(validateDocument(doc, registry)).some((i) => i.message.includes('重复'))).toBe(
      true,
    );
  });

  it('未注册的组件类型被拦截', () => {
    const doc = makeDocument();
    doc.slots.default[0].type = 'LcGhost';
    expect(getErrors(validateDocument(doc, registry)).some((i) => i.message.includes('未注册'))).toBe(
      true,
    );
  });

  it('非容器组件不允许带子节点', () => {
    const doc = makeDocument();
    doc.slots.default[0].slots = { default: [] };
    expect(
      getErrors(validateDocument(doc, registry)).some((i) => i.message.includes('不是容器组件')),
    ).toBe(true);
  });

  it('未声明的插槽被拦截', () => {
    const doc = makeDocument();
    doc.slots.footer = [];
    expect(
      getErrors(validateDocument(doc, registry)).some((i) => i.message.includes('未声明的插槽')),
    ).toBe(true);
  });

  it('未知动作类型被拦截', () => {
    const doc = makeDocument();
    doc.slots.default[0].events = [
      { on: 'click', actions: [{ type: 'unknownOp' }] },
    ];
    expect(
      getErrors(validateDocument(doc, registry)).some((i) => i.message.includes('未知动作类型')),
    ).toBe(true);
  });

  it('合法动作可以通过', () => {
    const doc = makeDocument();
    doc.slots.default[0].events = [
      { on: 'click', actions: [{ type: OP.SET_PROPS, target: 't1', payload: { text: '变化' } }] },
    ];
    expect(getErrors(validateDocument(doc, registry))).toHaveLength(0);
  });

  it('HTTP 数据源的 params/headers 必须是对象', () => {
    const doc = makeDocument();
    doc.slots.default[0].data = {
      kind: 'http',
      name: 'orders',
      url: '/api/orders',
      params: ['page=1'],
      headers: 'token',
    };
    const messages = getErrors(validateDocument(doc, registry)).map((issue) => issue.message);
    expect(messages.some((text) => text.includes('params'))).toBe(true);
    expect(messages.some((text) => text.includes('headers'))).toBe(true);
  });

  it('对象形式的 params/headers 可以通过', () => {
    const doc = makeDocument();
    doc.slots.default[0].data = {
      kind: 'http',
      name: 'orders',
      url: '/api/orders',
      params: { page: '1' },
      headers: { Authorization: 'Bearer t' },
    };
    expect(getErrors(validateDocument(doc, registry))).toHaveLength(0);
  });
});

describe('normalizeDocument', () => {
  it('补齐默认属性与默认样式', () => {
    const doc = makeDocument();
    doc.slots.default[0].props = {};
    doc.slots.default[0].style = {};
    const next = normalizeDocument(doc, registry);
    expect(next.slots.default[0].props.text).toBe('默认文本');
    expect(next.slots.default[0].style.fontSize).toBe(14);
  });

  it('不覆盖已有属性', () => {
    const doc = makeDocument();
    const next = normalizeDocument(doc, registry);
    expect(next.slots.default[0].props.text).toBe('你好');
  });
});

describe('styleToCss', () => {
  it('数值自动补 px，字符串原样保留', () => {
    const css = styleToCss({ padding: 12, width: '50%' });
    expect(css.padding).toBe('12px');
    expect(css.width).toBe('50%');
  });

  it('extraCss 优先级最高，可覆盖收敛字段', () => {
    const css = styleToCss({ background: '#fff', extraCss: { background: '#000' } });
    expect(css.background).toBe('#000');
  });

  it('四边距独立设置会覆盖简写', () => {
    const css = styleToCss({ padding: 12, paddingTop: 2, marginLeft: '8%' });
    expect(css.padding).toBe('12px');
    expect(css.paddingTop).toBe('2px');
    expect(css.marginLeft).toBe('8%');
  });

  it('自由定位输出绝对定位坐标', () => {
    const css = styleToCss({ positionMode: 'free', x: 30, y: '12%' });
    expect(css.position).toBe('absolute');
    expect(css.left).toBe('30px');
    expect(css.top).toBe('12%');
  });
});

describe('WidgetRegistry', () => {
  it('重复组件类型只保留第一份并记录错误', async () => {
    const local = new WidgetRegistry();
    const duplicated = defineManifest({
      type: 'LcText',
      title: '文本重复',
      group: GROUP.BASE,
      propsSchema: [],
      loader: () => Promise.resolve({}),
    });
    local.registerProvider({
      id: 'dup',
      sdkVersion: '1.0.0',
      mode: 'local',
      load: async () => [duplicated, duplicated],
    });
    await local.hydrate();
    expect(local.list()).toHaveLength(1);
    expect(local.errors.length).toBe(1);
  });

  it('provider 失败不抛异常', async () => {
    const local = new WidgetRegistry();
    local.registerProvider({
      id: 'broken',
      sdkVersion: '1.0.0',
      mode: 'esm',
      load: async () => {
        throw new Error('网络失败');
      },
    });
    await expect(local.hydrate()).resolves.toBe(local);
    expect(local.errors[0].providerId).toBe('broken');
  });
});
