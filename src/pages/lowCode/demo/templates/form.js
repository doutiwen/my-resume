// 模板：报名表单。带校验的表单项 + 提交成功态 + 再填一份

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

function field(id, props) {
  return {
    id,
    type: 'LcFormItem',
    props: {
      required: false,
      control: 'input',
      placeholder: '',
      options: [],
      minLength: 0,
      pattern: '',
      ...props,
    },
    style: {},
    events: [],
  };
}

export function createFormPage() {
  return {
    id: 'tpl-form-root',
    type: 'LcPage',
    props: { title: '活动报名' },
    style: { padding: 32, background: '#f5f7fb' },
    state: { submitted: false },
    events: [],
    slots: {
      default: [
        text('form-title', '活动报名', {
          fontSize: 28,
          fontWeight: 700,
          color: '#1f2328',
          textAlign: 'center',
        }),
        text('form-sub', '填写后我们会邮件确认，名额有限，先到先得。', {
          fontSize: 14,
          color: '#57606a',
          textAlign: 'center',
        }),
        box(
          'form-card',
          {
            padding: 28,
            background: '#ffffff',
            radius: 16,
            border: '1px solid #e4e8ee',
            extraCss: { maxWidth: '620px', width: '100%', margin: '0 auto' },
          },
          [
            {
              // 填写 submitUrl 后由表单自己提交；留空则走 events 里的 submit 动作
              id: 'form-main',
              type: 'LcForm',
              props: {
                submitText: '提交报名',
                labelWidth: 90,
                layout: 'vertical',
                submitUrl: '',
                method: 'POST',
                successText: '报名成功，确认信已发送到你的邮箱',
              },
              style: { padding: 0, background: 'transparent' },
              events: [
                {
                  on: 'submit',
                  actions: [{ type: 'setState', payload: { submitted: true } }],
                },
              ],
              slots: {
                default: [
                  field('form-name', {
                    label: '姓名',
                    name: 'name',
                    required: true,
                    control: 'input',
                    placeholder: '怎么称呼你',
                    minLength: 2,
                  }),
                  field('form-email', {
                    label: '邮箱',
                    name: 'email',
                    required: true,
                    control: 'input',
                    placeholder: '用于接收确认信',
                    pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$',
                  }),
                  field('form-count', {
                    label: '参加人数',
                    name: 'count',
                    control: 'number',
                    placeholder: '预计到场人数',
                  }),
                  field('form-role', {
                    label: '你的角色',
                    name: 'role',
                    control: 'select',
                    placeholder: '请选择',
                    options: [
                      { label: '产品经理', value: 'pm' },
                      { label: '设计师', value: 'design' },
                      { label: '开发者', value: 'dev' },
                      { label: '其他', value: 'other' },
                    ],
                  }),
                  field('form-note', {
                    label: '想了解的问题',
                    name: 'note',
                    control: 'input',
                    placeholder: '选填',
                  }),
                ],
              },
            },
            {
              id: 'form-success',
              type: 'LcIf',
              props: { when: 'state.submitted' },
              style: {},
              events: [],
              slots: {
                default: [
                  text('form-success-text', '报名成功，确认信已发送到你的邮箱。', {
                    fontSize: 14,
                    fontWeight: 600,
                    color: '#1a7f37',
                  }),
                  {
                    id: 'form-reset',
                    type: 'LcButton',
                    props: { text: '再填一份', variant: 'text' },
                    style: {},
                    events: [
                      {
                        on: 'click',
                        actions: [{ type: 'setState', payload: { submitted: false } }],
                      },
                    ],
                  },
                ],
              },
            },
          ],
        ),
        text('form-tip', '提交即表示同意活动主办方发送相关通知。', {
          fontSize: 12,
          color: '#8c959f',
          textAlign: 'center',
        }),
        {
          // 弹层动线：按钮打开、弹层关闭，两端都用 setProps 动作
          id: 'form-terms',
          type: 'LcButton',
          props: { text: '查看活动条款', variant: 'text' },
          style: {},
          events: [
            {
              on: 'click',
              actions: [{ type: 'setProps', target: 'form-dialog', payload: { visible: true } }],
            },
          ],
        },
        {
          id: 'form-dialog',
          type: 'LcDialog',
          props: { visible: false, title: '活动条款', width: 520 },
          style: { padding: 20 },
          events: [
            {
              on: 'close',
              actions: [{ type: 'setProps', target: 'form-dialog', payload: { visible: false } }],
            },
          ],
          slots: {
            default: [
              text('form-dialog-text', '1. 报名信息仅用于本次活动通知，结束后 30 天内删除。', {
                fontSize: 13,
                color: '#57606a',
              }),
              text('form-dialog-text2', '2. 如临时无法参加，请提前三天告知主办方。', {
                fontSize: 13,
                color: '#57606a',
              }),
              {
                id: 'form-dialog-close',
                type: 'LcButton',
                props: { text: '我知道了', variant: 'primary' },
                style: {},
                events: [
                  {
                    on: 'click',
                    actions: [
                      { type: 'setProps', target: 'form-dialog', payload: { visible: false } },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    },
  };
}
