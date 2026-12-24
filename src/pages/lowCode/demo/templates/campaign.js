// 模板：活动落地页。标题、卖点与报名按钮，报名后切换成功态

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

function feature(id, title, desc) {
  return box(
    id,
    { padding: 20, background: '#ffffff', radius: 12, border: '1px solid #e4e8ee' },
    [
      text(`${id}-title`, title, { fontSize: 15, fontWeight: 600, color: '#1f2328' }),
      text(`${id}-desc`, desc, { fontSize: 13, color: '#57606a', lineHeight: 1.7 }),
    ],
  );
}

export function createCampaignPage() {
  return {
    id: 'tpl-campaign-root',
    type: 'LcPage',
    props: { title: '春季新品发布会' },
    style: { padding: 32, background: '#f5f7fb' },
    // 报名状态：按钮写入，成功提示通过条件容器读取
    state: { registered: false },
    events: [],
    slots: {
      default: [
        box(
          'camp-hero',
          { padding: 44, background: '#ffffff', radius: 16, border: '1px solid #e4e8ee' },
          [
            text('camp-badge', '限时报名 · 前 100 名送周边', {
              fontSize: 13,
              fontWeight: 600,
              color: '#1677ff',
            }),
            text('camp-title', '把下一季的产品，提前交到你手上', {
              fontSize: 34,
              fontWeight: 700,
              color: '#1f2328',
              lineHeight: 1.3,
            }),
            text('camp-sub', '30 分钟产品发布 · 现场答疑 · 报名后邮件确认', {
              fontSize: 15,
              color: '#57606a',
            }),
            {
              id: 'camp-visual',
              type: 'LcImage',
              props: {
                src: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4MDAgMzIwIj48cmVjdCB3aWR0aD0iODAwIiBoZWlnaHQ9IjMyMCIgZmlsbD0iI2RiZWFmZSIvPjxjaXJjbGUgY3g9IjYzMCIgY3k9IjExMCIgcj0iMTIwIiBmaWxsPSIjOTNjNWZkIi8+PGNpcmNsZSBjeD0iNzEwIiBjeT0iMjUwIiByPSI5MCIgZmlsbD0iIzYwYTVmYSIvPjxyZWN0IHg9IjcyIiB5PSI5NiIgd2lkdGg9IjMyMCIgaGVpZ2h0PSIzMCIgcng9IjE1IiBmaWxsPSIjMTY3N2ZmIi8+PHJlY3QgeD0iNzIiIHk9IjE1MCIgd2lkdGg9IjI0MCIgaGVpZ2h0PSIxNiIgcng9IjgiIGZpbGw9IiM5M2M1ZmQiLz48cmVjdCB4PSI3MiIgeT0iMTg0IiB3aWR0aD0iMjgwIiBoZWlnaHQ9IjE2IiByeD0iOCIgZmlsbD0iIzkzYzVmZCIvPjxyZWN0IHg9IjcyIiB5PSIyMjgiIHdpZHRoPSIxMjAiIGhlaWdodD0iMzYiIHJ4PSIxOCIgZmlsbD0iI2ZmZmZmZiIvPjwvc3ZnPg==',
                alt: '活动主视觉',
                fit: 'cover',
              },
              style: { width: '100%', height: 180, radius: 12, background: '#dbeafe' },
              events: [],
            },
            box(
              'camp-actions',
              {
                padding: 0,
                background: 'transparent',
                extraCss: {
                  display: 'grid',
                  gridTemplateColumns: 'auto auto',
                  gap: '12px',
                  justifyContent: 'start',
                  marginTop: '4px',
                },
              },
              [
                {
                  id: 'camp-btn-join',
                  type: 'LcButton',
                  props: { text: '立即报名', variant: 'primary' },
                  style: {},
                  events: [
                    { on: 'click', actions: [{ type: 'setState', payload: { registered: true } }] },
                  ],
                },
                {
                  id: 'camp-btn-agenda',
                  type: 'LcButton',
                  props: { text: '查看议程', variant: 'default' },
                  style: {},
                  events: [
                    {
                      on: 'click',
                      actions: [
                        {
                          type: 'setProps',
                          target: 'camp-agenda',
                          payload: {
                            text: '议程：19:00 开场 · 19:10 新品发布 · 19:40 现场答疑',
                          },
                        },
                      ],
                    },
                  ],
                },
              ],
            ),
            text('camp-agenda', '议程将在报名后发送到你的邮箱', {
              fontSize: 13,
              color: '#8c959f',
            }),
            {
              id: 'camp-success',
              type: 'LcIf',
              props: { when: 'state.registered' },
              style: {},
              events: [],
              slots: {
                default: [
                  text('camp-success-text', '报名成功：留意邮箱里的确认信，我们现场见。', {
                    fontSize: 14,
                    fontWeight: 600,
                    color: '#1a7f37',
                  }),
                ],
              },
            },
          ],
        ),
        box(
          'camp-features',
          {
            padding: 0,
            background: 'transparent',
            extraCss: {
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '16px',
              marginTop: '4px',
            },
          },
          [
            feature('camp-f1', '真实体验', '现场提供可上手的新品样机，边看边试。'),
            feature('camp-f2', '限定权益', '报名用户可获得首发优惠码与专属资料包。'),
            feature('camp-f3', '小而精', '每场仅 60 席，留足时间和产品团队交流。'),
          ],
        ),
      ],
    },
  };
}
