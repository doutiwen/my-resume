// 拖拽共享状态：组件库写入 type，画布内拖动写入 sourceId
import { reactive } from 'vue';

export const dndState = reactive({ type: '', sourceId: '' });
