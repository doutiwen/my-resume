/**
 * 简历配置 → 渲染页面需要的标准模型（转换方法，纯函数，Node 与浏览器均可用）
 *
 * 输入是 resume.config.js 里那份简单直观的配置（work / projects / education 分开写、
 * 不需要 id 与 type），输出是 3D 场景与打印组件共用的稳定模型：
 * - 只保留白名单字段，联系方式（email / phone / location / links）不会进入产物；
 * - 自动生成条目 id、按开始时间排序、补默认值；
 * - 构建期完成能力证据、时间跨度等派生数据，运行时不再重复计算。
 */

const PERIOD_RE = /^(\d{4})\.(\d{2})$/;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const asString = (value, fallback = '') => (typeof value === 'string' ? value : fallback);

const asStringArray = (value) =>
  Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim()) : [];

function fail(path, message) {
  throw new Error(`[resume-config] ${path}: ${message}`);
}

function asConfigArray(value, path) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail(path, '必须是数组');
  return value;
}

function requireString(value, path) {
  if (typeof value !== 'string' || !value.trim()) fail(path, '必须是非空字符串');
  return value.trim();
}

function normalizePeriod(value, path) {
  if (typeof value !== 'string') fail(path, '必须是 YYYY.MM 格式的字符串');
  const match = PERIOD_RE.exec(value);
  if (!match) fail(path, '必须是 YYYY.MM 格式');
  const month = Number(match[2]);
  if (month < 1 || month > 12) fail(path, '月份必须在 01 到 12 之间');
  return value;
}

// 把 `YYYY.MM` 转成可比较的连续数值（单位：年）
export const periodNumber = (period) => {
  const [year, month] = String(period).split('.').map(Number);
  return year + (month - 1) / 12;
};

const toYearValue = (value) => (typeof value === 'number' ? value : periodNumber(value));

export const formatPeriod = (item) => `${item.start} — ${item.end ?? '至今'}`;

export const formatRange = (start, end) => `${start} — ${end ?? '至今'}`;

export const formatDuration = (start, end) => {
  const months = Math.max(1, Math.round((toYearValue(end) - toYearValue(start)) * 12));
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (!years) return `${rest} 个月`;
  return rest ? `${years} 年 ${rest} 个月` : `${years} 年`;
};

function normalizeEnd(value, path, start) {
  if (value === null || value === undefined || value === '' || value === '至今') return null;
  const end = normalizePeriod(value, path);
  if (periodNumber(end) < periodNumber(start)) {
    fail(path, '结束时间不能早于开始时间');
  }
  return end;
}

function normalizeMeta(raw) {
  const source = isObject(raw.meta) ? raw.meta : {};
  return {
    updatedAt: normalizePeriod(raw.updatedAt ?? source.updatedAt, 'updatedAt'),
    version: asString(raw.version ?? source.version),
  };
}

function normalizeBasic(raw) {
  const source = isObject(raw) ? raw : {};
  return {
    // 明确白名单：联系方式即使误填进配置，也不会进入转换结果
    name: requireString(source.name, 'basic.name'),
    title: requireString(source.title, 'basic.title'),
    tagline: asString(source.tagline),
    avatar: asString(source.avatar),
  };
}

function normalizeMetrics(raw) {
  const source = raw.metrics ?? raw.summary;
  const items = asConfigArray(source, 'metrics');
  return items.map((item, index) => {
    const path = `metrics[${index}]`;
    if (!isObject(item)) fail(path, '必须是对象');
    const value = Number(item.value);
    if (!Number.isFinite(value)) fail(`${path}.value`, '必须是数字');
    return {
      value,
      decimals: Number.isInteger(item.decimals) ? item.decimals : 0,
      unit: asString(item.unit),
      label: requireString(item.label, `${path}.label`),
    };
  });
}

function normalizeCapabilities(raw) {
  const items = asConfigArray(raw, 'capabilities');
  const seen = new Set();
  return items.map((item, index) => {
    const path = `capabilities[${index}]`;
    if (!isObject(item)) fail(path, '必须是对象');
    const id = requireString(item.id, `${path}.id`);
    if (seen.has(id)) fail(`${path}.id`, `能力 id 重复：${id}`);
    seen.add(id);
    return {
      id,
      name: requireString(item.name, `${path}.name`),
      desc: asString(item.desc),
    };
  });
}

// points / results 的列表项：字符串或 { text, capabilities: ['arch'] }
function normalizePoints(raw, path) {
  const items = asConfigArray(raw, path);
  return items
    .map((point, index) => {
      if (typeof point === 'string') {
        const text = point.trim();
        return text ? { text, capabilities: [] } : null;
      }
      if (!isObject(point)) {
        fail(`${path}[${index}]`, '必须是字符串或包含 text 的对象');
      }
      const text = asString(point.text).trim();
      if (!text) fail(`${path}[${index}].text`, '不能为空');
      const capabilities =
        typeof point.capabilities === 'string'
          ? [point.capabilities]
          : asStringArray(point.capabilities);
      return { text, capabilities };
    })
    .filter(Boolean);
}

function normalizeLinks(raw, path) {
  const items = asConfigArray(raw, path);
  return items
    .map((link) => {
      if (typeof link === 'string') {
        const url = link.trim();
        return url ? { label: url, url } : null;
      }
      if (!isObject(link)) return null;
      const url = asString(link.url).trim();
      if (!url) return null;
      return { label: asString(link.label).trim() || url, url };
    })
    .filter(Boolean);
}

function normalizeWorkItem(item, path) {
  if (!isObject(item)) fail(path, '必须是对象');
  const start = normalizePeriod(item.start, `${path}.start`);
  const end = normalizeEnd(item.end, `${path}.end`, start);
  return {
    type: 'work',
    start,
    end,
    title: requireString(item.title, `${path}.title`),
    org: asString(item.company ?? item.org).trim(),
    role: asString(item.role).trim(),
    bullets: normalizePoints(item.points ?? item.bullets, `${path}.points`),
    stack: asStringArray(item.stack),
    links: normalizeLinks(item.links, `${path}.links`),
    problem: '',
    decisions: [],
    results: [],
  };
}

function normalizeProjectItem(item, path) {
  if (!isObject(item)) fail(path, '必须是对象');
  const start = normalizePeriod(item.start, `${path}.start`);
  const end = normalizeEnd(item.end, `${path}.end`, start);
  const bullets = normalizePoints(item.results, `${path}.results`);
  return {
    type: 'project',
    start,
    end,
    title: requireString(item.title, `${path}.title`),
    org: asString(item.company ?? item.org).trim(),
    role: asString(item.role).trim(),
    bullets,
    // results 保留纯文本给打印与项目牌；能力证据走带标注的 bullets
    results: bullets.map((point) => point.text),
    problem: asString(item.problem),
    decisions: asStringArray(item.decisions),
    stack: asStringArray(item.stack),
    links: normalizeLinks(item.links, `${path}.links`),
  };
}

function normalizeEducationItem(item, path) {
  if (!isObject(item)) fail(path, '必须是对象');
  const start = normalizePeriod(item.start, `${path}.start`);
  const end = normalizeEnd(item.end, `${path}.end`, start);
  const school = requireString(item.school ?? item.org, `${path}.school`);
  const major = requireString(item.major ?? item.title, `${path}.major`);
  const note = asString(item.note).trim();
  return {
    type: 'edu',
    start,
    end,
    title: major,
    org: school,
    role: '',
    bullets: note ? [{ text: note, capabilities: [] }] : [],
    stack: [],
    links: [],
    problem: '',
    decisions: [],
    results: [],
  };
}

function normalizeSkills(raw) {
  const groups = asConfigArray(raw, 'skills');
  return groups.map((group, index) => {
    const path = `skills[${index}]`;
    if (!isObject(group)) fail(path, '必须是对象');
    const items = asConfigArray(group.items, `${path}.items`)
      .map((item, itemIndex) => {
        const itemPath = `${path}.items[${itemIndex}]`;
        if (typeof item === 'string') {
          const name = item.trim();
          return name ? { name, level: '', years: null } : null;
        }
        if (!isObject(item)) fail(itemPath, '必须是对象或字符串');
        const yearsValue = item.years;
        const years =
          yearsValue === null || yearsValue === undefined || yearsValue === ''
            ? null
            : Number(yearsValue);
        return {
          name: requireString(item.name, `${itemPath}.name`),
          level: asString(item.level),
          years: Number.isFinite(years) ? years : null,
        };
      })
      .filter(Boolean);
    return {
      group: requireString(group.group, `${path}.group`),
      items,
    };
  });
}

function collectTimeline(raw) {
  const work = asConfigArray(raw.work, 'work').map((item, index) => ({
    raw: normalizeWorkItem(item, `work[${index}]`),
    sourceOrder: 0,
  }));
  const projects = asConfigArray(raw.projects, 'projects').map((item, index) => ({
    raw: normalizeProjectItem(item, `projects[${index}]`),
    sourceOrder: 1,
  }));
  const education = asConfigArray(raw.education, 'education').map((item, index) => ({
    raw: normalizeEducationItem(item, `education[${index}]`),
    sourceOrder: 2,
  }));

  return [...work, ...projects, ...education]
    .map((item, index) => ({ ...item, index }))
    .sort(
      (a, b) =>
        periodNumber(a.raw.start) - periodNumber(b.raw.start) ||
        a.sourceOrder - b.sourceOrder ||
        a.index - b.index,
    )
    .map(({ raw: entry }) => entry);
}

export function normalizeResume(raw) {
  if (!isObject(raw)) throw new Error('[resume-config] 配置必须是一个对象');

  const meta = normalizeMeta(raw);
  const basic = normalizeBasic(raw.basic ?? raw.profile);
  const summary = normalizeMetrics(raw);
  const capabilities = normalizeCapabilities(raw.capabilities);
  const skills = normalizeSkills(raw.skills);

  // 时间排序后按类型生成稳定 id（work-1 / project-1 / edu-1）
  const counters = { work: 0, project: 0, edu: 0 };
  const timeline = collectTimeline(raw).map((entry) => {
    counters[entry.type] += 1;
    return { id: `${entry.type}-${counters[entry.type]}`, ...entry };
  });

  const timelineDesc = [...timeline].reverse();
  const workTimeline = timeline.filter((entry) => entry.type === 'work');
  const projectTimeline = timeline.filter((entry) => entry.type === 'project');
  const eduTimeline = timeline.filter((entry) => entry.type === 'edu');

  const updatedValue = periodNumber(meta.updatedAt);
  const timelineSpan = timeline.length
    ? timeline.reduce(
        (range, entry) => ({
          from: Math.min(range.from, periodNumber(entry.start)),
          to: Math.max(range.to, periodNumber(entry.end ?? meta.updatedAt)),
        }),
        { from: Infinity, to: -Infinity },
      )
    : { from: updatedValue, to: updatedValue };

  const capabilityEvidence = capabilities.reduce((map, capability) => {
    map[capability.id] = [];
    timeline.forEach((entry) => {
      entry.bullets.forEach((bullet) => {
        if (bullet.capabilities.includes(capability.id)) {
          map[capability.id].push({ entry, text: bullet.text });
        }
      });
    });
    return map;
  }, {});

  return {
    meta,
    basic,
    summary,
    capabilities,
    timeline,
    skills,
    defaultFocus: asString(raw.defaultFocus).trim(),
    derived: {
      timelineDesc,
      workTimeline,
      projectTimeline,
      eduTimeline,
      timelineSpan,
      capabilityEvidence,
    },
  };
}
