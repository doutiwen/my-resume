// 选择集：支持多选，选中态与文档彻底分离
import { reactive } from 'vue';

export function createSelection() {
  const state = reactive({
    selectedIds: [], // 多选集合
    selectedId: '', // 主选中项（属性面板使用）
    hoverId: '',
  });

  const api = {
    state,
    // additive 为真时追加/取消，否则单选
    select(id, additive = false) {
      if (!id) {
        api.clear();
        return;
      }
      if (!additive) {
        state.selectedIds = [id];
      } else if (state.selectedIds.includes(id)) {
        state.selectedIds = state.selectedIds.filter((item) => item !== id);
      } else {
        state.selectedIds = [...state.selectedIds, id];
      }
      state.selectedId = state.selectedIds[state.selectedIds.length - 1] || '';
    },
    isSelected(id) {
      return state.selectedIds.includes(id);
    },
    hover(id) {
      state.hoverId = id || '';
    },
    clear() {
      state.selectedIds = [];
      state.selectedId = '';
      state.hoverId = '';
    },
  };

  return api;
}
