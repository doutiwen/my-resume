// 规则注册表：所有规则按 基础 → 架构 → 生态 → 工程化 的顺序执行
// 顺序同时决定同名文件冲突时的覆盖优先级（后者覆盖前者）。
import { baseRules } from './base.js';
import { archRules } from './arch.js';
import { ecoRules } from './eco.js';
import { engRules } from './eng.js';

export const ALL_RULES = [...baseRules, ...archRules, ...ecoRules, ...engRules];

export function getRule(ruleId) {
  return ALL_RULES.find((rule) => rule.id === ruleId) || null;
}
