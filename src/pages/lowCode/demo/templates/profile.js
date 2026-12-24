// 模板：个人主页。头像区、简介、两张信息卡与可展开的项目列表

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

function infoCard(id, title, lines) {
  return box(
    id,
    { padding: 20, background: '#ffffff', radius: 12, border: '1px solid #e4e8ee' },
    [
      text(`${id}-title`, title, { fontSize: 15, fontWeight: 600, color: '#1f2328' }),
      ...lines.map((line, index) =>
        text(`${id}-line${index + 1}`, line, {
          fontSize: 13,
          color: '#57606a',
          lineHeight: 1.8,
        }),
      ),
    ],
  );
}

function projectItem(id, title, desc) {
  return box(id, { padding: 0, background: 'transparent', gap: 2 }, [
    text(`${id}-title`, title, { fontSize: 14, fontWeight: 600, color: '#1f2328' }),
    text(`${id}-desc`, desc, { fontSize: 12, color: '#57606a' }),
  ]);
}

export function createProfilePage() {
  return {
    id: 'tpl-profile-root',
    type: 'LcPage',
    props: { title: '个人主页' },
    style: { padding: 32, background: '#f5f7fb' },
    state: { showProjects: false },
    events: [],
    slots: {
      default: [
        box(
          'profile-head',
          {
            padding: 28,
            background: '#ffffff',
            radius: 16,
            border: '1px solid #e4e8ee',
            extraCss: {
              display: 'grid',
              gridTemplateColumns: '112px 1fr',
              gap: '24px',
              alignItems: 'center',
            },
          },
          [
            box(
              'profile-avatar',
              {
                width: 96,
                height: 96,
                radius: 48,
                background: '#1677ff',
                extraCss: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
              },
              [text('profile-avatar-text', '林', { fontSize: 36, fontWeight: 700, color: '#ffffff' })],
            ),
            box('profile-intro', { padding: 0, background: 'transparent' }, [
              text('profile-name', '林一', { fontSize: 26, fontWeight: 700, color: '#1f2328' }),
              text('profile-role', '前端工程师 · 低代码与可视化方向', {
                fontSize: 14,
                color: '#1677ff',
              }),
              text(
                'profile-bio',
                '喜欢把复杂交互拆成可组合的积木。最近在实践数据驱动渲染、表达式沙箱与零依赖导出。',
                { fontSize: 14, color: '#57606a', lineHeight: 1.8 },
              ),
            ]),
          ],
        ),
        box(
          'profile-grid',
          {
            padding: 0,
            background: 'transparent',
            extraCss: {
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '16px',
            },
          },
          [
            infoCard('profile-doing', '正在做', [
              '低代码工作台：拖拽搭页与单节点更新',
              '关注渲染粒度、表达式的可移植性',
            ]),
            infoCard('profile-contact', '联系我', [
              '邮箱：hello@example.com',
              '城市：上海 · 可远程',
            ]),
          ],
        ),
        {
          id: 'profile-btn-projects',
          type: 'LcButton',
          props: { text: '看看我的项目', variant: 'primary' },
          style: {},
          events: [
            { on: 'click', actions: [{ type: 'setState', payload: { showProjects: true } }] },
          ],
        },
        {
          id: 'profile-projects',
          type: 'LcIf',
          props: { when: 'state.showProjects' },
          style: {},
          events: [],
          slots: {
            default: [
              box(
                'profile-projects-card',
                { padding: 20, background: '#ffffff', radius: 12, border: '1px solid #e4e8ee' },
                [
                  text('profile-projects-title', '项目', {
                    fontSize: 15,
                    fontWeight: 600,
                    color: '#1f2328',
                  }),
                  projectItem(
                    'profile-p1',
                    '低代码工作台',
                    '文档即数据源，按节点订阅更新，导出零依赖 HTML。',
                  ),
                  projectItem(
                    'profile-p2',
                    '3D 太阳系',
                    'Three.js 场景与行星轨道演示，关注首屏性能。',
                  ),
                  projectItem(
                    'profile-p3',
                    '空间分析地图',
                    '二维地图与地球模式联动，统一专题色带与选中状态。',
                  ),
                  {
                    id: 'profile-collapse',
                    type: 'LcButton',
                    props: { text: '收起', variant: 'text' },
                    style: {},
                    events: [
                      {
                        on: 'click',
                        actions: [{ type: 'setState', payload: { showProjects: false } }],
                      },
                    ],
                  },
                ],
              ),
            ],
          },
        },
      ],
    },
  };
}
