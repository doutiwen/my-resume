import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import resumeConfig from '../../../resume.config.js';
import { normalizeResume } from '../normalizeResume.js';
import { buildWorldLayout } from '../buildWorldLayout.js';
import { BOARD_SIZES, getStationStyle } from '../boardSpecs.js';
import { BOARD_KEY, boardFileForKey } from '../../contracts/boardKeys.js';
import { bakeResumeBoards } from '../../../../../../scripts/resume-world/index.js';

function readPngInfo(filePath) {
  const buffer = fs.readFileSync(filePath);
  expect(buffer.subarray(1, 4).toString('ascii')).toBe('PNG');
  return {
    bytes: buffer.length,
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function expectRectInsideBoard(rect, boardMeta) {
  expect(Number.isFinite(rect.x)).toBe(true);
  expect(Number.isFinite(rect.y)).toBe(true);
  expect(rect.width).toBeGreaterThan(0);
  expect(rect.height).toBeGreaterThan(0);
  expect(Math.abs(rect.x) + rect.width / 2).toBeLessThanOrEqual(boardMeta.widthWorld / 2 + 1e-6);
  expect(Math.abs(rect.y) + rect.height / 2).toBeLessThanOrEqual(boardMeta.heightWorld / 2 + 1e-6);
}

describe('牌面烘焙产物与清单完整性', () => {
  let tempDir;
  let assetsDir;
  let resume;
  let boards;
  let capability;

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'txtResume-bake-'));
    assetsDir = path.join(tempDir, 'assets');
    resume = normalizeResume(resumeConfig);
    const world = buildWorldLayout(resume);
    const result = bakeResumeBoards({ resume, world, assetsDir });
    boards = result.boards;
    capability = result.capability;
  });

  afterAll(() => {
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('清单中的每个牌面都有对应 PNG，且像素尺寸与清单一致', () => {
    const manifestFiles = Object.values(boards).map((meta) => meta.file).sort();
    const filesOnDisk = fs.readdirSync(assetsDir).sort();
    expect(filesOnDisk).toEqual(manifestFiles);

    Object.entries(boards).forEach(([key, meta]) => {
      expect(meta.file, key).toBe(boardFileForKey(key));
      expect(meta.kind, key).toBeTruthy();
      expect(meta.widthWorld, key).toBeGreaterThan(0);
      expect(meta.heightWorld, key).toBeGreaterThan(0);
      const png = readPngInfo(path.join(assetsDir, meta.file));
      expect(png.bytes, key).toBeGreaterThan(100);
      expect(png.width, key).toBe(meta.pixelWidth);
      expect(png.height, key).toBe(meta.pixelHeight);
    });
  });

  it('入口、指标、终点、取票机、技能与全部站点牌均已生成', () => {
    const expectedKeys = [
      BOARD_KEY.entry,
      BOARD_KEY.terminal,
      BOARD_KEY.ticket,
      BOARD_KEY.skills,
      ...resume.summary.map((_, index) => BOARD_KEY.metric(index)),
      ...resume.timeline.map((entry) => BOARD_KEY.station(entry.id)),
    ];

    expectedKeys.forEach((key) => {
      expect(boards[key], key).toBeTruthy();
    });
    expect(boards[BOARD_KEY.entry].widthWorld).toBe(BOARD_SIZES.entry.width);
    expect(boards[BOARD_KEY.entry].heightWorld).toBe(BOARD_SIZES.entry.height);
    expect(boards[BOARD_KEY.terminal].widthWorld).toBe(BOARD_SIZES.terminal.width);
    expect(boards[BOARD_KEY.skills].widthWorld).toBe(BOARD_SIZES.skills.width);
    expect(boards[BOARD_KEY.ticket].widthWorld).toBe(BOARD_SIZES.ticket.width);

    resume.timeline.forEach((entry) => {
      const style = getStationStyle(entry.type);
      const meta = boards[BOARD_KEY.station(entry.id)];
      expect(meta.widthWorld, entry.id).toBe(style.width);
      expect(meta.heightWorld, entry.id).toBe(style.height);
    });

    // 站点牌已改为常驻完整牌面，不再生成序号小标签
    expect(Object.keys(boards).some((key) => key.startsWith('label-'))).toBe(false);
  });

  it('项目链接命中区域合法且位于牌面范围内', () => {
    const projectEntries = resume.timeline.filter(
      (entry) => entry.type === 'project' && (entry.links?.length ?? 0) > 0,
    );
    expect(projectEntries.length).toBeGreaterThan(0);

    resume.timeline.forEach((entry) => {
      const meta = boards[BOARD_KEY.station(entry.id)];
      if (entry.type !== 'project' || !entry.links?.length) {
        expect(meta.links ?? [], entry.id).toHaveLength(0);
        return;
      }
      expect(meta.links, entry.id).toHaveLength(entry.links.length);
      meta.links.forEach((link) => {
        expect(typeof link.url).toBe('string');
        expect(link.url.length).toBeGreaterThan(0);
        expectRectInsideBoard(link, meta);
      });
    });
  });

  it('能力换乘厅菜单、证据分页与命中区域完整且不越界', () => {
    const capabilityIds = resume.capabilities.map((cap) => cap.id);
    expect(capability.order).toEqual(capabilityIds);
    expect(capability.defaultId).toBe(capabilityIds[0] ?? null);
    expect(capability.menuRows.map((row) => row.capabilityId)).toEqual(capabilityIds);

    capability.menuRows.forEach((row) => {
      const meta = boards[BOARD_KEY.capabilityMenu(row.capabilityId)];
      expect(meta).toBeTruthy();
      expectRectInsideBoard(row, meta);
    });

    resume.capabilities.forEach((cap) => {
      const item = capability.items[cap.id];
      expect(item, cap.id).toBeTruthy();
      expect(item.menuKey).toBe(BOARD_KEY.capabilityMenu(cap.id));
      expect(boards[item.menuKey], item.menuKey).toBeTruthy();
      expect(item.pages.length).toBeGreaterThan(0);

      const evidenceIds = new Set(resume.timeline.map((entry) => entry.id));
      const expectedEvidenceCount = resume.derived.capabilityEvidence[cap.id]?.length ?? 0;
      let renderedEvidenceCount = 0;

      item.pages.forEach((page, pageIndex) => {
        expect(page.key).toBe(BOARD_KEY.capabilityDetail(cap.id, pageIndex));
        const meta = boards[page.key];
        expect(meta, page.key).toBeTruthy();
        expect(meta.kind).toBe('capability-detail');

        page.evidence.forEach((rect) => {
          expect(evidenceIds.has(rect.entryId), rect.entryId).toBe(true);
          expectRectInsideBoard(rect, meta);
        });
        renderedEvidenceCount += page.evidence.length;

        if (pageIndex === 0) expect(page.prev).toBeNull();
        else expect(page.prev).toBeTruthy();
        if (pageIndex === item.pages.length - 1) expect(page.next).toBeNull();
        else expect(page.next).toBeTruthy();

        if (page.prev) expectRectInsideBoard(page.prev, meta);
        if (page.next) expectRectInsideBoard(page.next, meta);
      });

      expect(renderedEvidenceCount).toBe(expectedEvidenceCount);
    });
  });
});

describe('烘焙清单的边界配置', () => {
  it('没有能力、技能、指标和时间经历时仍产出兜底牌面', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'txtResume-empty-bake-'));
    try {
      const assetsDir = path.join(tempDir, 'assets');
      const resume = normalizeResume({
        updatedAt: '2026.12',
        basic: { name: '测试', title: '工程师' },
        metrics: [],
        capabilities: [],
        work: [],
        projects: [],
        education: [],
        skills: [],
      });
      const world = buildWorldLayout(resume);
      const { boards, capability } = bakeResumeBoards({ resume, world, assetsDir });

      expect(boards[BOARD_KEY.entry]).toBeTruthy();
      expect(boards[BOARD_KEY.terminal]).toBeTruthy();
      expect(boards[BOARD_KEY.ticket]).toBeTruthy();
      expect(boards[BOARD_KEY.skills]).toBeTruthy();
      expect(boards[BOARD_KEY.capabilityMenuEmpty]).toBeTruthy();
      expect(boards[BOARD_KEY.capabilityDetailEmpty]).toBeTruthy();
      expect(capability.order).toEqual([]);
      expect(capability.defaultId).toBeNull();
      expect(capability.menuRows).toEqual([]);
      expect(capability.items).toEqual({});
      expect(capability.empty).toEqual({
        menuKey: BOARD_KEY.capabilityMenuEmpty,
        detailKey: BOARD_KEY.capabilityDetailEmpty,
      });
      expect(fs.existsSync(path.join(assetsDir, boards[BOARD_KEY.skills].file))).toBe(true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('能力证据较多时自动分页，分页按钮前后关系正确', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'txtResume-page-bake-'));
    try {
      const assetsDir = path.join(tempDir, 'assets');
      const work = Array.from({ length: 4 }, (_, workIndex) => ({
        start: `${2018 + workIndex}.01`,
        end: `${2019 + workIndex}.01`,
        title: `工程师 ${workIndex + 1}`,
        company: '某公司',
        points: Array.from({ length: 3 }, (_, pointIndex) => ({
          text: `第 ${workIndex * 3 + pointIndex + 1} 条证据：完成模块交付与性能优化验证`,
          capabilities: ['arch'],
        })),
      }));
      const resume = normalizeResume({
        updatedAt: '2026.12',
        basic: { name: '测试', title: '工程师' },
        capabilities: [{ id: 'arch', name: '架构设计', desc: '分层与模块边界' }],
        work,
      });
      const world = buildWorldLayout(resume);
      const { boards, capability } = bakeResumeBoards({ resume, world, assetsDir });
      const item = capability.items.arch;

      expect(item.pages.length).toBeGreaterThan(1);
      const totalEvidence = item.pages.reduce((sum, page) => sum + page.evidence.length, 0);
      expect(totalEvidence).toBe(12);
      item.pages.forEach((page, index) => {
        expect(boards[page.key]).toBeTruthy();
        if (index === 0) expect(page.prev).toBeNull();
        else expect(page.prev).toBeTruthy();
        if (index === item.pages.length - 1) expect(page.next).toBeNull();
        else expect(page.next).toBeTruthy();
      });
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('内容超出版面时构建期抛出带站点信息的可读错误', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'txtResume-overflow-bake-'));
    try {
      const resume = normalizeResume({
        updatedAt: '2026.12',
        basic: { name: '测试', title: '工程师' },
        work: [
          {
            start: '2020.01',
            end: '2022.01',
            title: '工程师',
            company: '某公司',
            points: Array.from({ length: 12 }, (_, index) => ({
              text: `第 ${index + 1} 条证据：完成模块交付与性能优化验证`,
            })),
          },
        ],
      });
      const world = buildWorldLayout(resume);
      expect(() =>
        bakeResumeBoards({ resume, world, assetsDir: path.join(tempDir, 'assets') }),
      ).toThrow(/工作站点 work-1/);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
