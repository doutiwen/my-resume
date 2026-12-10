/**
 * 整改建议
 *
 * 不做几何寻优，先做"参数级 what-if"：换高度层、加起降点，重跑同一张网络，
 * 只保留严格改善的候选。真实项目里这里会接航线局部重规划、临时走廊与人工方案，
 * 第一版把"建议 → 应用 → 对比"的闭环先跑通。
 *
 * 每个候选都是一次完整建网（20~300ms），所以候选集必须小：
 * 只试相邻高度层与 +1 站，不做笛卡尔积。
 */

import { createLowAltitudeNetwork } from './network.js';
import { toIncidentOptions } from './incidents.js';

const AGL_CANDIDATES = [60, 90, 120];

function buildCandidates(options, incident) {
  const candidates = [];

  // 站数优先：事件导致服务能力不足时，加站通常比换高度更有效
  if (options.stationCount < 4) {
    candidates.push({
      stationCount: options.stationCount + 1,
      layerAGL: options.layerAGL,
    });
  }

  for (const agl of AGL_CANDIDATES) {
    if (agl !== options.layerAGL) {
      candidates.push({ stationCount: options.stationCount, layerAGL: agl });
    }
  }

  // 临时禁飞区还可以"协调空域"：缩小半径往往比改网络参数更现实
  if (incident?.type === 'noFly') {
    for (const radius of [90, 60]) {
      if (radius < incident.radius) {
        candidates.push({
          stationCount: options.stationCount,
          layerAGL: options.layerAGL,
          incidentRadius: radius,
        });
      }
    }
  }

  return candidates;
}

function describeChange(current, candidate, incident) {
  const parts = [];
  if (candidate.stationCount !== current.stationCount) {
    parts.push(`起降点 ${current.stationCount} → ${candidate.stationCount}`);
  }
  if (candidate.layerAGL !== current.layerAGL) {
    parts.push(`离地高度 ${current.layerAGL} → ${candidate.layerAGL}m`);
  }
  if (candidate.incidentRadius && candidate.incidentRadius !== incident?.radius) {
    parts.push(`临时空域半径 ${incident.radius} → ${candidate.incidentRadius}m`);
  }
  return parts.join(' · ');
}

/**
 * @param {object} city 城市数据
 * @param {object} options 当前参数 { stationCount, layerAGL, demandCount }
 * @param {object} incident 当前事件
 * @param {object} currentNetwork 事件后、整改前的网络
 * @param {object} [config] limit：最多返回几条建议
 * @returns {Array} { options, label, delta, rejectedCount, approvalStatus }
 */
export function suggestRemedies(city, options, incident, currentNetwork, { limit = 2 } = {}) {
  if (!city || !incident || !currentNetwork?.metrics) return [];

  const suggestions = [];

  for (const candidate of buildCandidates(options, incident)) {
    // 缩小空域半径属于"协调措施"，重算时用缩小后的事件区
    const incidentForCandidate = candidate.incidentRadius
      ? { ...incident, radius: candidate.incidentRadius }
      : incident;

    const network = createLowAltitudeNetwork(city, {
      demandCount: options.demandCount,
      stationCount: candidate.stationCount,
      layerAGL: candidate.layerAGL,
      incidents: toIncidentOptions(incidentForCandidate),
    });

    const delta = {
      rejectedCount: network.approval.rejectedCount - currentNetwork.approval.rejectedCount,
      coverage: network.metrics.coverage - currentNetwork.metrics.coverage,
      avgMinutes: network.metrics.avgMinutes - currentNetwork.metrics.avgMinutes,
      p90Minutes: network.metrics.p90Minutes - currentNetwork.metrics.p90Minutes,
    };

    // 三类改善任一成立即可：少驳回、多覆盖、或覆盖不降的前提下更快
    const improvesRejected = delta.rejectedCount < 0;
    const improvesCoverage = delta.coverage > 0.01;
    const improvesTime = delta.avgMinutes < -0.1 && delta.coverage >= -0.005;
    if (!improvesRejected && !improvesCoverage && !improvesTime) continue;

    suggestions.push({
      options: candidate,
      incidentRadius: candidate.incidentRadius || null,
      label: describeChange(options, candidate, incident),
      delta,
      rejectedCount: network.approval.rejectedCount,
      approvalStatus: network.approval.status,
    });
  }

  // 先比"少几条驳回"，再比覆盖率，最后比时效
  suggestions.sort(
    (a, b) =>
      a.delta.rejectedCount - b.delta.rejectedCount ||
      b.delta.coverage - a.delta.coverage ||
      a.delta.avgMinutes - b.delta.avgMinutes
  );

  return suggestions.slice(0, limit);
}
