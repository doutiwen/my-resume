// 渲染单元：每个节点独立渲染，父级只传 nodeId，保证变更粒度为一个节点
import {
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  ref,
  shallowRef,
  watch,
  watchEffect,
} from 'vue';
import { MODE } from './constants';
import { triggerNodeEvent } from './action';
import { resolveNodeData } from './data-resolver';
import { CTX_KEY, DOC_KEY, MODE_KEY } from './keys';
import { loadWidget } from './loader';
import {
  createRepeatLocal,
  createScopedContext,
  readRepeat,
  repeatKey,
  resolveRepeatList,
} from './local-scope';
import { recordNodeRender } from './perf';
import { registry } from './registry';

const RenderNode = defineComponent({
  name: 'LcRenderNode',
  props: {
    nodeId: { type: String, required: true },
    // 父级循环下发的局部变量（item / index），普通节点为 null
    scope: { type: Object, default: null },
  },
  setup(props) {
    const store = inject(DOC_KEY);
    const ctx = inject(CTX_KEY);
    const mode = inject(MODE_KEY, MODE.PREVIEW);

    const node = shallowRef(store.getSnapshot(props.nodeId));
    const widget = shallowRef(null);
    const loadError = ref('');

    // 只订阅自己的节点：别的节点变化不会惊动这里
    const unsubscribe = store.subscribe(props.nodeId, (next) => {
      node.value = next;
    });
    onBeforeUnmount(unsubscribe);

    // 异步加载组件实现，带超时与错误态
    watchEffect(() => {
      const current = node.value;
      if (!current) return;
      const manifest = registry.get(current.type);
      if (!manifest) {
        loadError.value = `未注册组件: ${current.type}`;
        return;
      }
      let alive = true;
      loadWidget(current.type, manifest)
        .then((component) => {
          if (!alive) return;
          widget.value = component;
          loadError.value = '';
        })
        .catch((error) => {
          if (alive) loadError.value = error?.message || '组件加载失败';
        });
      return () => {
        alive = false;
      };
    });

    // 组件只用事件名上报，具体动作由内核解析
    // 带上局部作用域与事件载荷，表单 values 等数据可在动作参数里直接读取
    const createTriggerEvent = (current, localScope) => (eventName, payload) => {
      triggerNodeEvent(current, eventName, store, ctx, localScope, payload);
    };

    // 数据源：只在绑定对象变化时解析，避免属性改动导致重复请求
    const runtimeData = ref(null);
    const dataStatus = ref('idle');
    const dataError = ref('');
    let loadToken = 0;

    // 把数据源结果发布到上下文，供其他节点用 {{ sources.xxx }} 引用
    function publish(binding, data) {
      const name = binding?.name;
      if (!name || !ctx?.sources) return;
      ctx.sources[name] = data;
    }

    // 加载指定绑定；force 用于组件手动刷新，跳过请求缓存真正重打接口
    function loadBinding(binding, force = false) {
      const token = ++loadToken;
      dataError.value = '';
      if (!binding) {
        runtimeData.value = null;
        dataStatus.value = 'idle';
        return;
      }
      // 静态与表达式同步返回
      if (binding.kind !== 'http') {
        try {
          // 表达式数据源可能引用父级循环的 item，这里走带作用域的上下文
          runtimeData.value =
            binding.kind === 'static'
              ? binding.value
              : createScopedContext(ctx, props.scope).evaluate(binding.expr, {});
          dataStatus.value = 'success';
          publish(binding, runtimeData.value);
        } catch (error) {
          dataStatus.value = 'error';
          dataError.value = error?.message || '数据解析失败';
        }
        return;
      }
      // HTTP 请求带加载与错误态
      dataStatus.value = 'loading';
      resolveNodeData(binding, ctx, {}, { force })
        .then((result) => {
          if (token !== loadToken) return;
          runtimeData.value = result.data;
          dataStatus.value = result.status;
          publish(binding, result.data);
        })
        .catch((error) => {
          if (token !== loadToken) return;
          dataStatus.value = 'error';
          dataError.value = error?.message || '请求失败';
        });
    }

    watch(() => node.value?.data, (binding) => loadBinding(binding), { immediate: true });

    // 供组件触发的数据刷新：跳过缓存，真的重新请求
    const onRefresh = () => loadBinding(node.value?.data, true);


    // 渲染计数放在生命周期里，避免在 render 期间改写响应式状态
    onMounted(() => recordNodeRender(props.nodeId));
    onUpdated(() => recordNodeRender(props.nodeId));

    return () => {
      const current = node.value;
      if (!current) return null;

      const manifest = registry.get(current.type);
      // display: contents 让包裹层不产生盒子，避免改变页面布局
      const locked = current.meta?.locked === true;

      // 循环配置：编辑态只渲染一份便于选中，预览态按列表逐份展开
      const repeat = readRepeat(current);
      const outerScope = props.scope;
      const outerCtx = createScopedContext(ctx, outerScope);
      const items = repeat ? resolveRepeatList(repeat, outerCtx, runtimeData.value) : [];

      // 渲染单份：local 是这一份的局部变量，普通节点就等于父级作用域
      const renderOne = (local, copyKey) => {
        const wrapper = {
          key: copyKey,
          class: 'lc-node',
          'data-lc-id': current.id,
          'data-lc-type': current.type,
          'data-lc-locked': locked ? 'true' : undefined,
          // 标注循环份数，便于在画布里确认配置生效
          'data-lc-repeat': repeat ? String(items.length) : undefined,
          // 编辑态且未锁定时允许在画布内拖动
          draggable: mode === 'edit' && !locked ? 'true' : undefined,
          style: { display: 'contents' },
        };

        // 隐藏节点：预览态不渲染，编辑态显示占位便于恢复
        if (current.meta?.hidden === true) {
          if (mode === 'preview') return null;
          return h('div', wrapper, [
            h('div', { class: 'lc-node-tip lc-node-tip--hidden' }, `已隐藏：${current.type}`),
          ]);
        }

        if (loadError.value) {
          return h('div', wrapper, [
            h('div', { class: 'lc-node-tip lc-node-tip--error' }, loadError.value),
          ]);
        }
        if (!widget.value) {
          return h('div', wrapper, [
            h('div', { class: 'lc-node-tip lc-node-tip--loading' }, '加载中…'),
          ]);
        }

        const widgetProps = {
          node: current,
          data: runtimeData.value,
          dataStatus: dataStatus.value,
          dataError: dataError.value,
          // 循环体里的表达式走带局部变量的上下文
          ctx: local ? createScopedContext(ctx, local) : ctx,
          mode,
          onEvent: createTriggerEvent(current, local),
          onRefresh,
        };

        // 容器：把插槽内容交还给组件，子节点仍然由 RenderNode 负责
        if (manifest?.container) {
          const slots = {};
          for (const spec of manifest.container.slots) {
            slots[spec.name] = () =>
              (current.slots?.[spec.name] || []).map((child) =>
                // 子节点继承局部变量，循环体内可以直接写 {{ item.xxx }}
                h(RenderNode, { nodeId: child.id, key: child.id, scope: local }),
              );
          }
          return h('div', wrapper, [h(widget.value, widgetProps, slots)]);
        }

        return h('div', wrapper, [h(widget.value, widgetProps)]);
      };

      if (!repeat) return renderOne(outerScope, current.id);

      // 预览态没有数据就不渲染；编辑态始终保留一份，方便继续配置
      const copies = mode === 'edit' ? 1 : items.length;
      if (!copies) return null;

      const rendered = [];
      for (let index = 0; index < copies; index += 1) {
        const local = createRepeatLocal(repeat, items[index], index, outerScope);
        rendered.push(renderOne(local, `${current.id}::${repeatKey(repeat, items[index], index)}`));
      }
      // 编辑态给出份数提示，预览态保持真实渲染结果
      if (mode === 'edit') {
        rendered.unshift(
          h(
            'div',
            { class: 'lc-node-tip lc-node-tip--repeat' },
            `循环 ${items.length} 份（${repeat.itemName} / ${repeat.indexName}）`,
          ),
        );
      }
      return rendered;
    };

  },
});

export default RenderNode;
