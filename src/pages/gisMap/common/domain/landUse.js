/**
 * 自然资源业务字典（演示口径）
 * 统一地类、管控要素、配色、合规等级与提示文案，
 * 供资源图层样式、图例、合规规则与结果面板复用。
 */

/** 演示边界声明：所有规则与结论都必须带上，避免被当作审批依据 */
export const DISCLAIMER = '演示数据与示例规则，不作为用地审批法定依据';

/** 现状地类一级类：配色兼顾屏幕辨识度与图例可读性 */
export const LAND_USE_CATEGORIES = {
  耕地: { code: '01', color: '#E9C46A', strokeColor: '#A87F2A' },
  园地: { code: '02', color: '#F4A261', strokeColor: '#B8652A' },
  林地: { code: '03', color: '#4E9F63', strokeColor: '#2F6B40' },
  草地: { code: '04', color: '#A7C957', strokeColor: '#6F9436' },
  水域: { code: '11', color: '#6FA8DC', strokeColor: '#3E78B2' },
  建设用地: { code: '07', color: '#E07A5F', strokeColor: '#B3543B' },
  其他: { code: '12', color: '#D8C8A8', strokeColor: '#9C8F72' },
};

/** 未知地类的兜底样式 */
export const DEFAULT_LAND_USE_STYLE = { code: '00', color: '#94A3B8', strokeColor: '#64748B' };

/** 三类重点管控要素（category 与核查图层名称保持一致） */
export const CONTROL_LAYERS = {
  永久基本农田: {
    key: 'farmland',
    color: '#F59E0B',
    fillColor: 'rgba(245, 158, 11, 0.26)',
    strokeColor: '#B45309',
    dashed: true,
  },
  生态保护红线: {
    key: 'ecoRedline',
    color: '#DC2626',
    fillColor: 'rgba(220, 38, 38, 0.22)',
    strokeColor: '#991B1B',
    dashed: false,
  },
  城镇开发边界: {
    key: 'urbanBoundary',
    color: '#2563EB',
    fillColor: 'rgba(37, 99, 235, 0.12)',
    strokeColor: '#1D4ED8',
    dashed: true,
  },
};

/** 拟用地范围样式：与底图、专题图层都能区分 */
export const PARCEL_STYLE = {
  fillColor: 'rgba(15, 23, 42, 0.08)',
  strokeColor: '#0F172A',
  strokeWidth: 2.4,
  dashed: true,
};

/** 占压图斑样式：在类别色基础上加重描边，强调“被预检命中” */
export const OVERLAY_STYLE = { strokeWidth: 1.4 };

/** 合规等级：order 越大优先级越高，用于从多条提示里取总评 */
export const COMPLIANCE_LEVELS = {
  prohibited: { label: '禁止 / 重大管控', order: 3, color: '#DC2626' },
  restricted: { label: '限制', order: 2, color: '#EA580C' },
  attention: { label: '需补充手续', order: 1, color: '#D97706' },
  pass: { label: '未触发', order: 0, color: '#16A34A' },
};

/**
 * 面积类合规规则
 * key 与叠加结果聚合后的 category 对齐；code/condition 用于决策依据链追溯，
 * message 接收已格式化的面积与占比
 */
export const COMPLIANCE_RULES = [
  {
    key: '永久基本农田',
    code: 'R-FARMLAND-01',
    condition: '占压面积 > 0',
    level: 'prohibited',
    shortLabel: '占用永久基本农田',
    message: ({ areaText, ratioText, areaLabel = '拟用地' }) =>
      `占用永久基本农田 ${areaText}（占${areaLabel} ${ratioText}），按示例规则需严格论证并依法报批`,
  },
  {
    key: '生态保护红线',
    code: 'R-ECORED-01',
    condition: '占压面积 > 0',
    level: 'prohibited',
    shortLabel: '涉及生态保护红线',
    message: ({ areaText, ratioText, areaLabel = '拟用地' }) =>
      `涉及生态保护红线 ${areaText}（占${areaLabel} ${ratioText}），示例规则下原则上限制开发建设活动`,
  },
  {
    key: '耕地',
    code: 'R-CULTIVATED-01',
    condition: '占压面积 > 0',
    level: 'attention',
    shortLabel: '占用耕地',
    message: ({ areaText, ratioText, areaLabel = '拟用地' }) =>
      `占用耕地 ${areaText}（占${areaLabel} ${ratioText}），示例规则下需落实耕地占补平衡`,
  },
  {
    key: '林地',
    code: 'R-FOREST-01',
    condition: '占压面积 > 0',
    level: 'attention',
    shortLabel: '涉及林地',
    message: ({ areaText, ratioText, areaLabel = '拟用地' }) =>
      `涉及林地 ${areaText}（占${areaLabel} ${ratioText}），示例规则下需办理使用林地手续`,
  },
  {
    key: '草地',
    code: 'R-GRASS-01',
    condition: '占压面积 > 0',
    level: 'attention',
    shortLabel: '涉及草地',
    message: ({ areaText, ratioText, areaLabel = '拟用地' }) =>
      `涉及草地 ${areaText}（占${areaLabel} ${ratioText}），示例规则下需办理草原征占用审核手续`,
  },
];

/** 城镇开发边界规则特殊：只有勾选该图层时才判定“边界外”面积 */
export const BOUNDARY_RULE = {
  key: '城镇开发边界',
  code: 'R-BOUNDARY-01',
  condition: '边界外面积占预检范围比例 > 0.1%，且已勾选城镇开发边界图层',
  level: 'attention',
  shortLabel: '位于城镇开发边界外',
  message: ({ areaText, ratioText, areaLabel = '拟用地' }) =>
    `拟用地有 ${areaText} 位于城镇开发边界外（占${areaLabel} ${ratioText}），示例规则下需说明规划符合性`,
};
