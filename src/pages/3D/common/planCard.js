/**
 * 低空方案卡（Canvas 2D）
 *
 * 为什么不用三维截图：
 *   截图受机位、时段、后处理与设备像素比影响，换台机器导出的就是另一张图；
 *   而且航路常被楼体遮挡，审批问题在截图里根本看不出来。
 *   方案卡用同一份规划数据平面重绘：可读、稳定、能直接贴进文档。
 *
 * 为什么不做 PDF / 对比卡：
 *   第一版只解决"单方案可带走"这一件事；等真的有人拿它去汇报，再谈排版与多页。
 *
 * 依赖：只读 network / city 的纯数据，不碰 three。
 */

import { formatScenarioValue, SCENARIO_STATUS_LABEL } from './analysis/scenario.js';

export const PLAN_CARD_SIZE = { width: 1440, height: 900 };

const COLORS = {
  text: '#eaf6ff',
  dim: '#7f95a5',
  faint: '#5f7484',
  cyan: '#49d7ff',
  amber: '#ffc857',
  red: '#ff5d5d',
  green: '#5ee2a0',
};

const FONT_CN = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
const FONT_MONO = 'Consolas, "SF Mono", "JetBrains Mono", monospace';

const LAYOUT = {
  pad: 48,
  map: { x: 48, y: 140, size: 700 },
  panel: { x: 800, y: 140, w: 592, h: 700 },
  footerY: 872,
};

const ROUTE_COLORS = {
  approved: COLORS.cyan,
  warning: COLORS.amber,
  rejected: COLORS.red,
};

const STATUS_COLORS = {
  approved: COLORS.green,
  conditional: COLORS.amber,
  rejected: '#ff7b7b',
};

function roundRectPath(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function hexToRgba(hex, alpha) {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatDate(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

/** [x, z] 折线 → 画布路径 */
function tracePolyline(ctx, points, project, close = false) {
  ctx.beginPath();
  points.forEach((point, index) => {
    const [px, py] = project(point[0], point[1]);
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  if (close) ctx.closePath();
}

function drawBackground(ctx) {
  const { width, height } = PLAN_CARD_SIZE;
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, '#05090f');
  gradient.addColorStop(1, '#0b1620');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // 顶部青色辉光：纯黑卡面会像截图，留一点光让标题有落点
  const glow = ctx.createRadialGradient(260, -120, 0, 260, -120, 640);
  glow.addColorStop(0, 'rgba(73, 215, 255, 0.16)');
  glow.addColorStop(1, 'rgba(73, 215, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, 420);
}

function drawHeader(ctx, { network, seed, generatedAt }) {
  const { width } = PLAN_CARD_SIZE;
  const pad = LAYOUT.pad;

  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.dim;
  // letterSpacing 是新接口，不支持时退回普通字距，不影响布局
  if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
  ctx.fillText('LOW ALTITUDE LOGISTICS · PLAN CARD', pad, 54);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  ctx.font = `600 30px ${FONT_CN}`;
  ctx.fillStyle = COLORS.text;
  ctx.fillText('低空物流网络 · 规划方案', pad, 92);

  ctx.font = `12px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText('程序化城市 · 需求 → 选址 → 避障航路 → 审批 → 指标', pad, 118);

  ctx.textAlign = 'right';
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.cyan;
  ctx.fillText(`SEED ${seed ?? '—'}`, width - pad, 54);

  ctx.font = `11px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.faint;
  ctx.fillText(formatDate(generatedAt), width - pad, 76);

  ctx.font = `11px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText(
    `${network.options.stationCount} 站 · ${network.options.demandCount} 需求 · AGL ${network.options.layerAGL}m`,
    width - pad,
    98
  );
  ctx.textAlign = 'left';
}

function drawGrid(ctx, map) {
  const step = map.size / 20;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 20; i++) {
    ctx.strokeStyle = i % 5 === 0 ? 'rgba(73, 215, 255, 0.09)' : 'rgba(73, 215, 255, 0.04)';
    const x = map.x + i * step;
    const y = map.y + i * step;
    ctx.beginPath();
    ctx.moveTo(x, map.y);
    ctx.lineTo(x, map.y + map.size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(map.x, y);
    ctx.lineTo(map.x + map.size, y);
    ctx.stroke();
  }
}

function drawBlocks(ctx, city, project) {
  ctx.fillStyle = 'rgba(19, 35, 49, 0.95)';
  ctx.strokeStyle = 'rgba(66, 104, 132, 0.36)';
  ctx.lineWidth = 1;

  for (const block of city.blocks || []) {
    if (!block.polygon?.length) continue;
    tracePolyline(ctx, block.polygon, project, true);
    ctx.fill();
    ctx.stroke();
  }
}

function drawRivers(ctx, city, project, scaleX) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (const river of city.rivers || []) {
    if (!river.centerline?.length) continue;
    tracePolyline(ctx, river.centerline, project);

    ctx.strokeStyle = 'rgba(16, 52, 76, 0.92)';
    ctx.lineWidth = Math.max(2, river.halfWidth * 2 * scaleX);
    ctx.stroke();

    // 水面只描一条细高光，整条河填亮色会盖住航路
    ctx.strokeStyle = 'rgba(73, 215, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawRoads(ctx, city, project) {
  ctx.beginPath();
  for (const road of city.roads || []) {
    const points = road.centerline || [];
    points.forEach((point, index) => {
      const [px, py] = project(point[0], point[2]);
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
  }
  ctx.strokeStyle = 'rgba(96, 128, 150, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawNoFlyZones(ctx, network, project, scaleX) {
  for (const zone of network.noFlyZones || []) {
    const [px, py] = project(zone.x, zone.z);
    const radius = Math.max(6, zone.radius * scaleX);

    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 77, 79, 0.1)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 77, 79, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `9px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(255, 143, 143, 0.92)';
    ctx.textAlign = 'center';
    ctx.fillText('NFZ', px, py - radius - 5);
    ctx.textAlign = 'left';
  }
}

function drawRoutes(ctx, network, project) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (const route of network.routes || []) {
    if (!route.path?.length) continue;
    const color = ROUTE_COLORS[route.status] || COLORS.cyan;

    ctx.beginPath();
    route.path.forEach((point, index) => {
      const [px, py] = project(point.x, point.z);
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });

    // 光带：宽而淡的底线叠一条细亮线，比单线更像航路光条
    if (route.status !== 'rejected') {
      ctx.strokeStyle = hexToRgba(color, 0.12);
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    if (route.status === 'rejected') ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawDemand(ctx, network, project) {
  for (const point of network.demand || []) {
    const [px, py] = project(point.x, point.z);
    // 权重归一化后通常 0.02~0.2，开方拉开大小差异，避免全是小点
    const radius = 1.8 + Math.sqrt(point.weight || 0) * 11;

    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 179, 71, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 153, 0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function drawStations(ctx, network, project) {
  (network.stations || []).forEach((station, index) => {
    const [px, py] = project(station.x, station.z);

    ctx.beginPath();
    ctx.arc(px, py, 15, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(73, 215, 255, 0.12)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#0a1822';
    ctx.fill();
    ctx.strokeStyle = COLORS.cyan;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(px, py, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = '#d9f4ff';
    ctx.fill();

    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillStyle = '#bdeeff';
    ctx.fillText(`S${index + 1}`, px + 12, py - 9);
  });
}

function drawLegend(ctx, map) {
  const items = [
    { color: COLORS.cyan, label: '审批通过', shape: 'line' },
    { color: COLORS.amber, label: '告警', shape: 'line' },
    { color: COLORS.red, label: '驳回', shape: 'line' },
    { color: COLORS.cyan, label: '起降点', shape: 'dot' },
    { color: '#ffb347', label: '需求点', shape: 'dot' },
    { color: '#ff4d4f', label: '禁飞区', shape: 'ring' },
  ];

  const x = map.x + 16;
  const y = map.y + map.size - 40;
  const height = 26;

  // 先量再画：不同字体下标签宽度会变，固定宽度会在右侧留一截空胶囊
  ctx.font = `10px ${FONT_CN}`;
  const contentWidth = items.reduce(
    (sum, item) => sum + (item.shape === 'line' ? 20 : 14) + ctx.measureText(item.label).width + 14,
    0
  );

  ctx.save();
  roundRectPath(ctx, x, y, contentWidth + 10, height, 7);
  ctx.fillStyle = 'rgba(4, 10, 16, 0.8)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = `10px ${FONT_CN}`;
  ctx.textBaseline = 'middle';
  let cursor = x + 12;

  for (const item of items) {
    if (item.shape === 'line') {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cursor, y + height / 2);
      ctx.lineTo(cursor + 14, y + height / 2);
      ctx.stroke();
      cursor += 20;
    } else if (item.shape === 'dot') {
      ctx.beginPath();
      ctx.arc(cursor + 4, y + height / 2, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = item.color;
      ctx.fill();
      cursor += 14;
    } else {
      ctx.beginPath();
      ctx.arc(cursor + 4, y + height / 2, 4.5, 0, Math.PI * 2);
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      cursor += 14;
    }

    ctx.fillStyle = '#9fb0bf';
    ctx.fillText(item.label, cursor, y + height / 2);
    cursor += ctx.measureText(item.label).width + 14;
  }

  ctx.restore();
  ctx.textBaseline = 'alphabetic';
}

function drawMap(ctx, { network, city, project, scaleX }) {
  const map = LAYOUT.map;

  ctx.save();
  roundRectPath(ctx, map.x, map.y, map.size, map.size, 14);
  ctx.clip();
  ctx.fillStyle = '#071019';
  ctx.fillRect(map.x, map.y, map.size, map.size);

  drawGrid(ctx, map);
  drawBlocks(ctx, city, project);
  drawRivers(ctx, city, project, scaleX);
  drawRoads(ctx, city, project);
  drawNoFlyZones(ctx, network, project, scaleX);
  drawRoutes(ctx, network, project);
  drawDemand(ctx, network, project);
  drawStations(ctx, network, project);
  drawLegend(ctx, map);

  ctx.restore();

  roundRectPath(ctx, map.x, map.y, map.size, map.size, 14);
  ctx.strokeStyle = 'rgba(73, 215, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawKpiTile(ctx, x, y, w, h, label, value) {
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.fill();

  ctx.font = `11px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText(label, x + 14, y + 24);

  ctx.font = `600 28px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.text;
  ctx.fillText(value, x + 14, y + 64);
}

function drawPanel(ctx, network) {
  const { x, y, w, h } = LAYOUT.panel;
  const pad = 24;
  const left = x + pad;
  const right = x + w - pad;

  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fillStyle = 'rgba(12, 24, 36, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(73, 215, 255, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const metrics = network.metrics;

  // ---- 关键指标 ----
  ctx.font = `600 11px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText('关键指标', left, y + 30);

  const kpis = [
    ['覆盖率', formatScenarioValue('percent', metrics.coverage)],
    ['平均时效', formatScenarioValue('minutes', metrics.avgMinutes)],
    ['P90 时效', formatScenarioValue('minutes', metrics.p90Minutes)],
    ['航路冲突', formatScenarioValue('count', metrics.conflictCount)],
  ];
  const tileW = (w - pad * 2 - 12) / 2;
  kpis.forEach(([label, value], index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    drawKpiTile(ctx, left + col * (tileW + 12), y + 44 + row * 106, tileW, 96, label, value);
  });

  // ---- 审批结论 ----
  ctx.font = `600 11px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText('审批结论', left, y + 286);

  const status = network.approval.status;
  const statusColor = STATUS_COLORS[status] || COLORS.dim;
  roundRectPath(ctx, left, y + 298, 96, 28, 14);
  ctx.fillStyle = hexToRgba(statusColor, 0.14);
  ctx.fill();

  ctx.font = `600 12px ${FONT_CN}`;
  ctx.fillStyle = statusColor;
  ctx.textAlign = 'center';
  ctx.fillText(SCENARIO_STATUS_LABEL[status] || '—', left + 48, y + 317);
  ctx.textAlign = 'left';

  ctx.font = `11px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText(
    `驳回 ${network.approval.rejectedCount} 条 · 告警 ${network.approval.warningCount} 条`,
    left + 110,
    y + 317
  );

  // ---- 方案参数 ----
  ctx.font = `600 11px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText('方案参数', left, y + 368);

  const params = [
    ['离地高度', `${network.options.layerAGL} m`],
    ['起降点', `${network.stations.length} 站`],
    ['需求点', `${network.demand.length} 个`],
    ['航路', `${metrics.routeCount} 条`],
    ['安全间隔', `${network.options.separation} m`],
    ['时效阈值', `${network.options.maxMinutes} min`],
  ];
  const colWidth = (w - pad * 2) / 2;

  params.forEach(([label, value], index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const rowX = left + col * colWidth;
    const rowY = y + 396 + row * 28;

    ctx.font = `11px ${FONT_CN}`;
    ctx.fillStyle = COLORS.faint;
    ctx.fillText(label, rowX, rowY);

    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = 'right';
    ctx.fillText(value, rowX + colWidth - 16, rowY);
    ctx.textAlign = 'left';
  });

  // ---- 审批问题 ----
  ctx.font = `600 11px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText('审批问题', left, y + 486);

  const issues = network.approval.issues || [];
  if (issues.length === 0) {
    ctx.font = `11px ${FONT_CN}`;
    ctx.fillStyle = COLORS.green;
    ctx.fillText('全部航路符合当前规则', left, y + 510);
  } else {
    issues.slice(0, 3).forEach((issue, index) => {
      ctx.font = `11px ${FONT_CN}`;
      ctx.fillStyle = issue.level === 'error' ? '#ff9d9d' : '#ffd27a';
      const prefix = issue.level === 'error' ? '驳回' : '告警';
      ctx.fillText(`${prefix} · ${truncate(issue.message, 42)}`, left, y + 510 + index * 22);
    });
  }

  // ---- 假设与边界 ----
  ctx.font = `600 11px ${FONT_CN}`;
  ctx.fillStyle = COLORS.dim;
  ctx.fillText('假设与边界', left, y + 596);

  const notes = [
    '· 规划级仿真：阈值、禁飞区与需求均为示意值，不等同于空管系统。',
    '· 单高度层 A* 避障；同站共线航段不计冲突，未考虑排队、换电与天气。',
    '· 本卡由同一份规划数据平面重绘，不是三维截图。',
  ];
  ctx.font = `10px ${FONT_CN}`;
  ctx.fillStyle = COLORS.faint;
  notes.forEach((note, index) => {
    ctx.fillText(note, left, y + 622 + index * 22);
  });

  // 右下角签名位，避免面板底部空得发虚
  ctx.font = `10px ${FONT_MONO}`;
  ctx.fillStyle = 'rgba(95, 116, 132, 0.7)';
  ctx.textAlign = 'right';
  ctx.fillText('PROGRAMMATIC CITY / AIRSPACE', right, y + 676);
  ctx.textAlign = 'left';

  // 分隔线：最后画，避免被卡片底色盖住
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, y + 262);
  ctx.lineTo(right, y + 262);
  ctx.stroke();
}

/** 问题文案来自审批层，可能很长；按字符截断，避免压到卡片边缘 */
function truncate(text, maxLength) {
  if (!text) return '';
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

function drawFooter(ctx) {
  const { width } = PLAN_CARD_SIZE;
  const pad = LAYOUT.pad;

  ctx.font = `10px ${FONT_CN}`;
  ctx.fillStyle = COLORS.faint;
  ctx.fillText('程序化城市 · 低空物流规划', pad, LAYOUT.footerY);

  ctx.textAlign = 'right';
  ctx.fillText('规划级仿真，不是空管系统', width - pad, LAYOUT.footerY);
  ctx.textAlign = 'left';
}

/**
 * 在给定 canvas 上绘制方案卡
 * @param {object} options network / city / seed / generatedAt
 */
export function drawPlanCard(ctx, options) {
  const { network, city } = options;
  if (!ctx || !network?.metrics || !city) return false;

  const { width, height } = PLAN_CARD_SIZE;
  ctx.clearRect(0, 0, width, height);
  drawBackground(ctx);

  const bounds = city.bounds;
  const minX = bounds?.minX ?? -city.halfSize;
  const maxX = bounds?.maxX ?? city.halfSize;
  const minZ = bounds?.minZ ?? -city.halfSize;
  const maxZ = bounds?.maxZ ?? city.halfSize;
  const map = LAYOUT.map;
  const scaleX = map.size / (maxX - minX || 1);
  const scaleZ = map.size / (maxZ - minZ || 1);
  const project = (x, z) => [map.x + (x - minX) * scaleX, map.y + (z - minZ) * scaleZ];

  drawHeader(ctx, {
    network,
    seed: options.seed,
    generatedAt: options.generatedAt || new Date(),
  });
  drawMap(ctx, { network, city, project, scaleX });
  drawPanel(ctx, network);
  drawFooter(ctx);

  return true;
}

/** 按设备像素比放大绘制，导出 2× PNG（2880 × 1800） */
export function renderPlanCard(canvas, options = {}) {
  const scale = options.scale ?? 2;
  const { width, height } = PLAN_CARD_SIZE;
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  // 导出时不要受页面主题影响
  if (!drawPlanCard(ctx, options)) return null;
  return canvas;
}

/** 触发浏览器下载；toBlob 比 toDataURL 省一轮 base64 编码 */
export function downloadPlanCard(canvas, filename = 'low-altitude-plan.png') {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve(true);
    }, 'image/png');
  });
}
