<template>
  <div
    class="lc-data-table"
    :class="{
      'is-bordered': bordered,
      'is-compact': compact,
      'is-zebra': zebra,
    }"
    :style="css"
  >
    <div class="lc-data-table__scroll">
      <table>
        <thead>
          <tr>
            <th v-for="col in columnList" :key="col.key" :style="colStyle(col)">{{ col.title }}</th>
          </tr>
        </thead>
        <tbody>
          <template v-if="!columnList.length">
            <tr>
              <td class="lc-data-table__empty">暂无列配置</td>
            </tr>
          </template>
          <template v-else-if="!visibleRows.length">
            <tr>
              <td class="lc-data-table__empty" :colspan="columnList.length">暂无数据</td>
            </tr>
          </template>
          <template v-else>
            <tr
              v-for="(row, index) in visibleRows"
              :key="rowKey(row, index)"
              @click="emitRow(row)"
            >
              <td v-for="col in columnList" :key="col.key" :style="colStyle(col)">
                {{ cellText(row, col) }}
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <div v-if="paged" class="lc-data-table__pager">
      <button type="button" :disabled="currentPage <= 1" @click="go(currentPage - 1)">上一页</button>
      <button
        v-for="page in pageList"
        :key="page"
        type="button"
        :class="{ 'is-active': page === currentPage }"
        @click="go(page)"
      >
        {{ page }}
      </button>
      <button type="button" :disabled="currentPage >= totalPages" @click="go(currentPage + 1)">
        下一页
      </button>
      <span class="lc-data-table__total">共 {{ rows.length }} 条</span>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { getByPath } from '../../../core/context';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  ctx: { type: Object, default: null },
  onEvent: { type: Function, default: () => {} },
});

const css = computed(() => styleToCss(props.node.style));

const rows = computed(() => (Array.isArray(props.data) ? props.data : []));

const columns = computed(() => props.node.props?.columns);

const columnList = computed(() => {
  if (!Array.isArray(columns.value)) return [];
  return columns.value
    .filter((col) => col && col.key != null && col.key !== '')
    .map((col) => {
      const align = ['left', 'center', 'right'].includes(col.align) ? col.align : undefined;
      return {
        key: String(col.key),
        title: col.title != null && col.title !== '' ? String(col.title) : String(col.key),
        width: col.width,
        align,
      };
    });
});

const zebra = computed(() => props.node.props?.zebra !== false);
const bordered = computed(() => props.node.props?.bordered !== false);
const compact = computed(() => props.node.props?.compact === true);

const pageSize = computed(() => {
  const size = Number(props.node.props?.pageSize);
  return Number.isFinite(size) && size > 0 ? Math.floor(size) : 0;
});
const paged = computed(() => pageSize.value > 0);
const totalPages = computed(() =>
  paged.value ? Math.max(1, Math.ceil(rows.value.length / pageSize.value)) : 1,
);
const currentPage = ref(1);

// 数据或页容量变化时收敛页码，避免停在空页
watch([() => rows.value.length, pageSize], () => {
  if (currentPage.value > totalPages.value) currentPage.value = totalPages.value;
  if (currentPage.value < 1) currentPage.value = 1;
});

const visibleRows = computed(() => {
  if (!paged.value) return rows.value;
  const start = (currentPage.value - 1) * pageSize.value;
  return rows.value.slice(start, start + pageSize.value);
});

// 页码最多展示 7 个，围绕当前页滑动
const pageList = computed(() => {
  const total = totalPages.value;
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  let start = Math.max(1, currentPage.value - 3);
  const end = Math.min(total, start + 6);
  start = Math.max(1, end - 6);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
});

function go(page) {
  const next = Math.min(Math.max(1, page), totalPages.value);
  currentPage.value = next;
}

function rowKey(row, index) {
  if (row && typeof row === 'object' && row.id != null) return String(row.id);
  return index;
}

function colStyle(col) {
  const style = {};
  if (col.width != null && col.width !== '') {
    style.width = typeof col.width === 'number' ? `${col.width}px` : col.width;
  }
  if (col.align) style.textAlign = col.align;
  return style;
}

// 单元格值统一走表达式解析，取不到值显示占位符
function cellText(row, col) {
  let value = getByPath(row, col.key);
  if (typeof value === 'string' && props.ctx?.expr) {
    value = props.ctx.expr(value, { row, data: props.data });
  }
  if (value == null || value === '') return '-';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return '-';
    }
  }
  return String(value);
}

function emitRow(row) {
  props.onEvent('row-click', row);
}
</script>

<style scoped>
.lc-data-table {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: hidden;
}
.lc-data-table__scroll {
  overflow: auto;
}
.lc-data-table table {
  width: 100%;
  border-collapse: collapse;
  color: inherit;
  font-size: inherit;
}
.lc-data-table th,
.lc-data-table td {
  padding: 8px 10px;
  text-align: left;
  border-color: transparent;
}
.lc-data-table th {
  font-weight: 600;
  background: color-mix(in srgb, currentColor 6%, transparent);
}
.lc-data-table.is-bordered th,
.lc-data-table.is-bordered td {
  border: 1px solid color-mix(in srgb, currentColor 16%, transparent);
}
.lc-data-table.is-compact th,
.lc-data-table.is-compact td {
  padding: 4px 8px;
}
.lc-data-table.is-zebra tbody tr:nth-child(even) {
  background: color-mix(in srgb, currentColor 4%, transparent);
}
.lc-data-table tbody tr {
  cursor: pointer;
}
.lc-data-table tbody tr:hover {
  background: color-mix(in srgb, currentColor 8%, transparent);
}
.lc-data-table__empty {
  text-align: center;
  opacity: 0.55;
  cursor: default;
}
.lc-data-table__pager {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
}
.lc-data-table__pager button {
  min-width: 24px;
  padding: 2px 6px;
  border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font-size: 12px;
  cursor: pointer;
}
.lc-data-table__pager button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.lc-data-table__pager button.is-active {
  border-color: #1677ff;
  background: #1677ff;
  color: #ffffff;
}
.lc-data-table__total {
  margin-left: auto;
  opacity: 0.6;
}
</style>
