/**
 * 预检结果导出（CSV / GeoJSON）
 * 纯函数只负责生成文本内容，下载动作由组件里的 Blob + <a> 完成，便于单测。
 */
import { COMPLIANCE_LEVELS } from './landUse.js';
import { formatAreaHa } from './format.js';

/** CSV 字段转义：包含逗号、引号、换行时整体加引号 */
function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsvLine(cells) {
  return cells.map(csvCell).join(',');
}

function levelLabelOf(level) {
  return COMPLIANCE_LEVELS[level]?.label ?? level ?? '';
}

/**
 * 生成预检结果 CSV
 * 前半部分是预检对象与结论摘要，后半部分是占压明细 + 未落到图斑的补充提示（如边界外）
 * @param {{
 *   parcelName?: string,
 *   area?: number,
 *   areaLabel?: string,
 *   rows?: Array<{key: string, area: number, ratio: number}>,
 *   conclusion?: object
 * }} preflight
 * @returns {string} 以 CRLF 换行的 CSV 文本（不含 BOM）
 */
export function buildPreflightCsv(preflight = {}) {
  const {
    parcelName = '',
    area = 0,
    areaLabel = '拟用地',
    rows = [],
    conclusion = null,
  } = preflight;
  const items = conclusion?.items ?? [];
  const itemByKey = new Map(items.map((item) => [item.key, item]));
  const lines = [];

  lines.push(toCsvLine(['预检对象', parcelName || '未命名范围']));
  lines.push(toCsvLine([`${areaLabel}面积`, formatAreaHa(area)]));
  if (conclusion) {
    lines.push(toCsvLine(['预检结论', `${conclusion.levelLabel}：${conclusion.title}`]));
    lines.push(toCsvLine(['结论摘要', conclusion.summary]));
  }
  lines.push('');
  lines.push(
    toCsvLine(['类型', '占压面积(公顷)', `占${areaLabel}比例(%)`, '提示等级', '提示说明'])
  );

  const seen = new Set();
  for (const row of rows) {
    const item = itemByKey.get(row.key);
    lines.push(
      toCsvLine([
        row.key,
        (row.area / 10000).toFixed(2),
        (row.ratio * 100).toFixed(1),
        item ? levelLabelOf(item.level) : '',
        item ? item.message : '',
      ])
    );
    seen.add(row.key);
  }

  // 补充提示：例如未与边界产生交叠、但位于城镇开发边界外的情形
  for (const item of items) {
    if (seen.has(item.key)) continue;
    lines.push(
      toCsvLine([
        item.shortLabel ?? item.key,
        (item.area / 10000).toFixed(2),
        (item.ratio * 100).toFixed(1),
        levelLabelOf(item.level),
        item.message,
      ])
    );
  }

  if (conclusion?.disclaimer) {
    lines.push('');
    lines.push(toCsvLine(['说明', conclusion.disclaimer]));
  }

  return lines.join('\r\n');
}

/**
 * 生成预检结果 GeoJSON：逐个占压图斑输出，并附带结论元数据
 * @param {{
 *   parcelName?: string,
 *   area?: number,
 *   overlayFeatures?: Array<object>,
 *   conclusion?: object
 * }} preflight
 */
export function buildPreflightGeoJson(preflight = {}) {
  const {
    parcelName = '',
    area = 0,
    overlayFeatures = [],
    conclusion = null,
  } = preflight;

  const features = overlayFeatures.map((feature, index) => {
    const overlay = feature?.properties?.overlay ?? {};
    const subject = feature?.properties?.subject ?? {};
    return {
      type: 'Feature',
      id: feature?.id ?? `overlay-${index + 1}`,
      geometry: feature?.geometry ?? null,
      properties: {
        category: overlay.category || overlay.layerName || '未分类',
        name: overlay.name ?? '',
        layerName: overlay.layerName ?? '',
        parcelName: subject.name ?? parcelName ?? '',
      },
    };
  });

  return {
    type: 'FeatureCollection',
    name: 'preflight-result',
    metadata: {
      parcelName,
      area: Number(area) || 0,
      areaText: formatAreaHa(area),
      conclusion: conclusion
        ? {
            level: conclusion.level,
            levelLabel: conclusion.levelLabel,
            title: conclusion.title,
            summary: conclusion.summary,
          }
        : null,
      disclaimer: conclusion?.disclaimer ?? '',
    },
    features,
  };
}
