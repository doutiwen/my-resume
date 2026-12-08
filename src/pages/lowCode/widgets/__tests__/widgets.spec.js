// 新增组件回归：注册、契约字段、容器插槽与默认值归一化
import { beforeEach, describe, expect, it } from 'vitest';
import { CONTROL, GROUP, SECTION } from '../../core/constants';
import { WidgetRegistry } from '../../core/registry';
import { getErrors, normalizeDocument, validateDocument } from '../../core/validate';
import { installBuiltinWidgets } from '../index';

const NEW_TYPES = [
  'LcChart',
  'LcDataTable',
  'LcForm',
  'LcFormItem',
  'LcJsonView',
  'LcTabs',
  'LcRealtimeLine',
];

const EXPECTED_GROUP = {
  LcChart: GROUP.CHART,
  LcDataTable: GROUP.DISPLAY,
  LcForm: GROUP.FORM,
  LcFormItem: GROUP.FORM,
  LcJsonView: GROUP.DISPLAY,
  LcTabs: GROUP.LAYOUT,
  LcRealtimeLine: GROUP.CHART,
};

function makeNode(id, type, extra = {}) {
  return { id, type, version: 1, props: {}, style: {}, events: [], ...extra };
}

describe('新增内置组件', () => {
  let registry;

  beforeEach(async () => {
    registry = new WidgetRegistry();
    installBuiltinWidgets(registry);
    await registry.hydrate();
  });

  it('全部注册成功且没有 provider 错误', () => {
    expect(registry.errors).toEqual([]);
    for (const type of NEW_TYPES) expect(registry.has(type)).toBe(true);
  });

  it('契约完整：分组、属性字段、默认值与加载器', () => {
    const controlValues = Object.values(CONTROL);
    const sectionValues = Object.values(SECTION);

    for (const type of NEW_TYPES) {
      const manifest = registry.get(type);
      expect(manifest.group).toBe(EXPECTED_GROUP[type]);
      expect(typeof manifest.loader).toBe('function');
      expect(typeof manifest.defaultProps).toBe('function');
      expect(typeof manifest.defaultStyle).toBe('function');

      for (const field of manifest.propsSchema) {
        expect(field.name).toBeTruthy();
        expect(field.label).toBeTruthy();
        expect(sectionValues).toContain(field.section);
        expect(controlValues).toContain(field.control);
      }
    }
  });

  it('容器组件声明插槽，节点文档可通过校验', () => {
    expect(registry.get('LcForm').container.slots.map((slot) => slot.name)).toEqual(['default']);
    expect(registry.get('LcTabs').container.slots.map((slot) => slot.name)).toEqual([
      'tab1',
      'tab2',
      'tab3',
      'tab4',
      'tab5',
      'tab6',
    ]);

    const doc = makeNode('root', 'LcPage', {
      slots: {
        default: [
          makeNode('chart', 'LcChart', {
            data: { kind: 'static', value: [{ label: 'A', value: 1 }] },
          }),
          makeNode('table', 'LcDataTable'),
          makeNode('json', 'LcJsonView'),
          makeNode('realtime', 'LcRealtimeLine'),
          makeNode('form', 'LcForm', {
            slots: { default: [makeNode('item', 'LcFormItem')] },
          }),
          makeNode('tabs', 'LcTabs', {
            slots: { tab1: [makeNode('t1', 'LcText')], tab2: [] },
          }),
        ],
      },
    });

    expect(getErrors(validateDocument(doc, registry))).toEqual([]);
  });

  it('归一化补齐默认属性与默认样式', () => {
    const chart = normalizeDocument(makeNode('root', 'LcChart'), registry);
    expect(chart.props.chartType).toBe('bar');
    expect(chart.props.showLegend).toBe(true);
    expect(chart.props.showValue).toBe(false);
    expect(chart.style.height).toBe(260);
    expect(chart.events).toEqual([]);

    const form = normalizeDocument(makeNode('form', 'LcForm'), registry);
    expect(form.props.submitText).toBe('提交');
    expect(form.props.layout).toBe('vertical');
  });
});
