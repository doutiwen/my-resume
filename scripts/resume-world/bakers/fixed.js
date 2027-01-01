import {
  BOARD_SIZES,
  BOARD_PIXELS_PER_UNIT,
} from '../../../src/pages/txtResume/common/pipeline/boardSpecs.js';
import {
  BOARD_KEY,
  boardFileForKey,
} from '../../../src/pages/txtResume/common/contracts/boardKeys.js';
import { wrapText } from '../wrapText.js';
import {
  COLORS,
  createSurface,
  setFont,
  drawTextBlock,
  drawDivider,
  finishBoard,
  formatMetricValue,
} from '../canvas.js';

/** 入口站名牌、量化指标牌、终点牌与取票机牌面烘焙 */

// ---------- 入口 / 指标 / 终点 / 取票机 ----------

export function bakeEntryBoard(resume) {
  const size = BOARD_SIZES.entry;
  const surface = createSurface(size, BOARD_PIXELS_PER_UNIT.entry);
  const { width, height } = size;
  const padX = 0.16;
  const top = height / 2 - 0.12;

  const hasAvatar = Boolean(resume.basic.avatar);
  const avatarRadius = 0.34;
  const avatarCenterX = -width / 2 + padX + avatarRadius;
  const textLeft = hasAvatar ? avatarCenterX + avatarRadius + 0.22 : -width / 2 + padX;
  const textWidth = width / 2 - padX - textLeft;

  let cursorTop = top;
  const nameHeight = drawTextBlock(surface, {
    text: resume.basic.name,
    x: textLeft,
    top: cursorTop,
    fontSize: 0.27,
    maxWidth: textWidth,
    lineHeight: 1.25,
    color: COLORS.text,
    outline: 0.035,
  });
  cursorTop -= nameHeight + 0.065;

  const titleHeight = drawTextBlock(surface, {
    text: resume.basic.title,
    x: textLeft,
    top: cursorTop,
    fontSize: 0.105,
    maxWidth: textWidth,
    lineHeight: 1.35,
    color: COLORS.muted,
    outline: 0.025,
  });
  cursorTop -= titleHeight + 0.075;

  if (resume.basic.tagline) {
    const availableHeight = Math.max(0.08, cursorTop + height / 2 - 0.1);
    let taglineSize = 0.074;
    for (; taglineSize >= 0.05; taglineSize -= 0.004) {
      setFont(surface, taglineSize);
      const lines = wrapText(resume.basic.tagline, textWidth * surface.ppu, (str) =>
        surface.ctx.measureText(str).width,
      );
      if (lines.length * 1.4 * taglineSize <= availableHeight) break;
    }
    drawTextBlock(surface, {
      text: resume.basic.tagline,
      x: textLeft,
      top: cursorTop,
      fontSize: Math.max(0.05, taglineSize),
      maxWidth: textWidth,
      lineHeight: 1.4,
      color: COLORS.text,
    });
  }

  return finishBoard(surface, boardFileForKey(BOARD_KEY.entry), 'entry');
}

export function bakeMetricBoard(metric, index) {
  const size = BOARD_SIZES.metric;
  const surface = createSurface(size, BOARD_PIXELS_PER_UNIT.metric);
  const { width, height } = size;
  const top = height / 2 - 0.075;

  const valueHeight = drawTextBlock(surface, {
    text: formatMetricValue(metric),
    x: 0,
    top,
    fontSize: 0.2,
    maxWidth: width - 0.1,
    lineHeight: 1.15,
    color: COLORS.text,
    align: 'center',
    outline: 0.025,
  });
  drawTextBlock(surface, {
    text: metric.label ?? '',
    x: 0,
    top: top - valueHeight - 0.055,
    fontSize: 0.058,
    maxWidth: width - 0.14,
    lineHeight: 1.35,
    color: COLORS.muted,
    align: 'center',
  });

  const key = BOARD_KEY.metric(index);
  return finishBoard(surface, boardFileForKey(key), key);
}

export function bakeTerminalBoard(resume) {
  const size = BOARD_SIZES.terminal;
  const surface = createSurface(size, BOARD_PIXELS_PER_UNIT.terminal);
  const { width, height } = size;
  const left = -width / 2 + 0.18;
  const maxWidth = width - 0.36;
  const top = height / 2 - 0.13;

  let cursorTop = top;
  const headingHeight = drawTextBlock(surface, {
    text: '终点站 · NOW',
    x: left,
    top: cursorTop,
    fontSize: 0.2,
    maxWidth,
    color: COLORS.text,
    outline: 0.03,
  });
  cursorTop -= headingHeight + 0.115;

  const updatedHeight = drawTextBlock(surface, {
    text: `更新于 ${resume.meta.updatedAt}`,
    x: left,
    top: cursorTop,
    fontSize: 0.1,
    maxWidth,
    color: COLORS.muted,
  });
  cursorTop -= updatedHeight + 0.075;

  if (resume.meta.version) {
    drawTextBlock(surface, {
      text: `版本 ${resume.meta.version}`,
      x: left,
      top: cursorTop,
      fontSize: 0.07,
      maxWidth,
      color: COLORS.dim,
    });
  }

  return finishBoard(surface, boardFileForKey(BOARD_KEY.terminal), 'terminal');
}

export function bakeTicketSign() {
  const size = BOARD_SIZES.ticket;
  const surface = createSurface(size, BOARD_PIXELS_PER_UNIT.ticket);
  const { width, height } = size;
  const top = height / 2 - 0.055;

  const titleHeight = drawTextBlock(surface, {
    text: '打印简历',
    x: 0,
    top,
    fontSize: 0.076,
    maxWidth: width - 0.06,
    lineHeight: 1.25,
    color: COLORS.text,
    align: 'center',
    outline: 0.03,
  });
  drawTextBlock(surface, {
    text: '点击取票',
    x: 0,
    top: top - titleHeight - 0.025,
    fontSize: 0.046,
    maxWidth: width - 0.06,
    lineHeight: 1.3,
    color: COLORS.muted,
    align: 'center',
  });

  return finishBoard(surface, boardFileForKey(BOARD_KEY.ticket), 'ticket');
}

