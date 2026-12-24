// 模板：数据看板。指标卡 + 趋势图 + 明细表，数据全部来自静态数据源

function text(id, value, style = {}) {
  return { id, type: 'LcText', props: { text: value }, style, events: [] };
}

function box(id, style, children) {
  return {
    id,
    type: 'LcBox',
    props: {},
    style,
    events: [],
    slots: { default: children },
  };
}

function statCard(id, value, label, hint) {
  return box(
    id,
    { padding: 18, background: '#ffffff', radius: 12, border: '1px solid #e4e8ee' },
    [
      text(`${id}-value`, value, { fontSize: 26, fontWeight: 700, color: '#1f2328' }),
      text(`${id}-label`, label, { fontSize: 13, color: '#57606a' }),
      text(`${id}-hint`, hint, { fontSize: 11, color: '#8c959f' }),
    ],
  );
}

function sectionCard(id, title, children) {
  return box(
    id,
    { padding: 20, background: '#ffffff', radius: 12, border: '1px solid #e4e8ee' },
    [text(`${id}-title`, title, { fontSize: 15, fontWeight: 600 }), ...children],
  );
}

export function createDashboardPage() {
  return {
    id: 'tpl-dashboard-root',
    type: 'LcPage',
    props: { title: '运营数据看板' },
    style: { padding: 28, background: '#f5f7fb' },
    events: [],
    slots: {
      default: [
        box('dash-head', { padding: 0, background: 'transparent' }, [
          text('dash-title', '运营数据看板', { fontSize: 26, fontWeight: 700, color: '#1f2328' }),
          text('dash-sub', '最近 7 天 · 数据每天 08:00 更新', {
            fontSize: 13,
            color: '#57606a',
          }),
        ]),
        box(
          'dash-stats',
          {
            padding: 0,
            background: 'transparent',
            extraCss: {
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '14px',
            },
          },
          [
            statCard('dash-s1', '12,480', '今日访问', '较昨日 +8.2%'),
            statCard('dash-s2', '1,286', '新增用户', '较昨日 +3.1%'),
            statCard('dash-s3', '4.8%', '注册转化', '目标 5.0%'),
            statCard('dash-s4', '3m42s', '平均停留', '较上周 +12s'),
          ],
        ),
        sectionCard('dash-chart-card', '访问趋势', [
          {
            id: 'dash-chart',
            type: 'LcChart',
            props: { chartType: 'line', showLegend: false, showValue: false },
            style: { padding: 0, background: 'transparent', height: 240 },
            events: [],
            data: {
              kind: 'static',
              value: [
                { label: '周一', value: 8200 },
                { label: '周二', value: 9320 },
                { label: '周三', value: 9010 },
                { label: '周四', value: 11040 },
                { label: '周五', value: 11860 },
                { label: '周六', value: 10420 },
                { label: '周日', value: 12480 },
              ],
            },
          },
        ]),
        sectionCard('dash-table-card', '渠道明细', [
          {
            id: 'dash-table',
            type: 'LcDataTable',
            props: {
              columns: [
                { key: 'channel', title: '渠道' },
                { key: 'visits', title: '访问', align: 'right' },
                { key: 'rate', title: '转化率', align: 'right' },
              ],
              pageSize: 0,
              zebra: true,
              bordered: false,
              compact: false,
            },
            style: { padding: 0, background: 'transparent', fontSize: 13 },
            events: [],
            data: {
              kind: 'static',
              value: [
                { channel: '自然搜索', visits: 4820, rate: '5.2%' },
                { channel: '社群分享', visits: 3260, rate: '6.8%' },
                { channel: '内容推荐', visits: 2810, rate: '3.9%' },
                { channel: '直接访问', visits: 1590, rate: '4.4%' },
              ],
            },
          },
        ]),
      ],
    },
  };
}
