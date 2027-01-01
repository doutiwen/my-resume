import fs from 'node:fs';
import path from 'node:path';
import { BOARD_KEY } from '../../src/pages/txtResume/common/contracts/boardKeys.js';
import { ensureFont } from './canvas.js';
import { bakeEntryBoard, bakeMetricBoard, bakeTerminalBoard, bakeTicketSign } from './bakers/fixed.js';
import { bakeStationBoard } from './bakers/station.js';
import { bakeCapabilityInterchange } from './bakers/capability.js';
import { bakeSkillsBoard } from './bakers/skills.js';

/**
 * 构建期牌面烘焙入口
 *
 * 把归一化后的简历渲染成静态 PNG 牌面，并返回 assets.boards 清单与能力交互元数据。
 */

export function bakeResumeBoards({ resume, world, assetsDir }) {
  ensureFont();
  fs.mkdirSync(assetsDir, { recursive: true });

  const boards = {};
  const outputs = [];
  const add = (key, { buffer, meta }) => {
    boards[key] = meta;
    outputs.push([meta.file, buffer]);
  };

  add(BOARD_KEY.entry, bakeEntryBoard(resume));
  (resume.summary ?? []).forEach((metric, index) => {
    add(BOARD_KEY.metric(index), bakeMetricBoard(metric, index));
  });
  add(BOARD_KEY.terminal, bakeTerminalBoard(resume));
  add(BOARD_KEY.ticket, bakeTicketSign());

  const stationByEntry = new Map(
    world.timeline.stations.map((station) => [station.entryId, station]),
  );
  resume.timeline.forEach((entry, index) => {
    const station = stationByEntry.get(entry.id) ?? {
      order: String(index + 1).padStart(2, '0'),
    };
    add(BOARD_KEY.station(entry.id), bakeStationBoard(entry, station));
  });

  const capability = bakeCapabilityInterchange(resume, add);
  bakeSkillsBoard(resume, add);

  outputs.forEach(([file, buffer]) => {
    fs.writeFileSync(path.join(assetsDir, file), buffer);
  });

  return { boards, capability };
}
