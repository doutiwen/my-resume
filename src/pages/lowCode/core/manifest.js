// 组件契约：一个组件 = 一份 manifest + 一个纯展示组件
import { CONTROL, GROUP, SECTION, SDK_VERSION } from './constants';

const SECTION_VALUES = Object.values(SECTION);
const CONTROL_VALUES = Object.values(CONTROL);
const GROUP_VALUES = Object.values(GROUP);

// 校验并补全单个属性字段
function normalizeField(field, manifestType) {
  const label = field.label || field.name;
  if (!field.name) {
    throw new Error(`[lc] ${manifestType} 的属性字段缺少 name`);
  }
  if (!SECTION_VALUES.includes(field.section)) {
    throw new Error(
      `[lc] ${manifestType}.${field.name} 的 section 不合法: ${field.section}`,
    );
  }
  if (!CONTROL_VALUES.includes(field.control)) {
    throw new Error(
      `[lc] ${manifestType}.${field.name} 的 control 不合法: ${field.control}`,
    );
  }
  return { ...field, label };
}

/**
 * 定义组件契约
 * 必填：type / title / group / propsSchema / loader
 */
export function defineManifest(raw) {
  if (!raw || !raw.type) {
    throw new Error('[lc] manifest 缺少 type');
  }
  if (!GROUP_VALUES.includes(raw.group)) {
    throw new Error(`[lc] ${raw.type} 的 group 不合法: ${raw.group}`);
  }
  if (typeof raw.loader !== 'function') {
    throw new Error(`[lc] ${raw.type} 缺少 loader`);
  }

  const propsSchema = (raw.propsSchema || []).map((field) =>
    normalizeField(field, raw.type),
  );

  return {
    sdkVersion: SDK_VERSION,
    container: null,
    defaultStyle: () => ({}),
    ...raw,
    propsSchema,
    defaultProps: raw.defaultProps || (() => ({})),
  };
}

// 判断远端组件声明的契约版本是否与宿主主版本兼容
export function isSdkCompatible(sdkVersion) {
  if (!sdkVersion) return false;
  const hostMajor = SDK_VERSION.split('.')[0];
  return String(sdkVersion).split('.')[0] === hostMajor;
}
