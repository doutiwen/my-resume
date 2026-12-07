// 对外 API：页面只需要这几个函数，不直接依赖内部规则与模板
export { composeProject, resolveSelections } from './compose.js';
export { diffProjects, diffLines } from './diff.js';
export { buildTree, flattenDirs, findNode } from './tree.js';
export { validateProject } from './validate.js';
export { OPTION_GROUPS, OPTIONS, DEFAULT_SELECTIONS, getOption, getOptionValue, getAvailableValues, describeSelections } from './options.js';
export { DEPS_CATALOG, CATALOG_UPDATED_AT } from '../data/deps-catalog.js';
export { ALL_RULES } from './rules/index.js';
