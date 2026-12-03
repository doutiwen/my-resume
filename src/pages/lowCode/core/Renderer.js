// 渲染器入口：注入文档仓库与上下文，渲染根节点
import { defineComponent, h, provide } from 'vue';
import RenderNode from './RenderNode';
import { CTX_KEY, DOC_KEY, MODE_KEY } from './keys';

export default defineComponent({
  name: 'LcRenderer',
  props: {
    store: { type: Object, required: true },
    context: { type: Object, required: true },
    mode: { type: String, default: 'preview' },
  },
  setup(props) {
    // 依赖通过注入下发，组件不接触任何全局单例
    provide(DOC_KEY, props.store);
    provide(CTX_KEY, props.context);
    provide(MODE_KEY, props.mode);

    return () => {
      // 依赖文档版本号：整份替换后根节点 id 可能变化，需要重新渲染
      void props.store.meta?.version;
      const rootId = props.store?.root?.id;
      if (!rootId) return null;
      return h('div', { class: 'lc-render-root' }, [
        h(RenderNode, { nodeId: rootId, key: rootId }),
      ]);
    };
  },
});
