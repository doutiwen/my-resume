import { getStationStyle } from '../../../src/pages/txtResume/common/pipeline/boardSpecs.js';
import {
  BOARD_KEY,
  boardFileForKey,
} from '../../../src/pages/txtResume/common/contracts/boardKeys.js';
import { wrapText } from '../wrapText.js';
import {
  COLORS,
  createSurface,
  toCanvasX,
  toCanvasTopY,
  setFont,
  drawTextBlock,
  drawDivider,
  roundedRectPath,
  finishBoard,
  formatEntryPeriod,
} from '../canvas.js';

/** 主线站点牌烘焙：工作（成果 + 技术栈）、项目（双栏展示牌）、教育 */

// ---------- 主线站点牌通用辅助 ----------

function fitBulletLines(
  surface,
  bullets,
  { maxWidth, lineHeight = 1.45, startFont = 0.056, minFont = 0.03, availableHeight },
) {
  const { ctx } = surface;
  const maxWidthPx = maxWidth * surface.ppu;
  for (let fontSize = startFont; fontSize >= minFont - 1e-9; fontSize -= 0.003) {
    setFont(surface, fontSize);
    const lines = [];
    bullets.forEach((text) => {
      lines.push(
        ...wrapText(`· ${text}`, maxWidthPx, (str) => ctx.measureText(str).width),
      );
    });
    const height = lines.length * lineHeight * fontSize;
    if (height <= availableHeight + 1e-6) {
      return { fontSize, lines, height };
    }
  }
  return null;
}

function drawPresetLines(surface, lines, { x, top, fontSize, lineHeight, color }) {
  if (!lines.length) return;
  const { ctx } = surface;
  const fontPx = setFont(surface, fontSize);
  const stepPx = lineHeight * fontPx;
  const xPx = toCanvasX(surface, x);
  const topPx = toCanvasTopY(surface, top);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = color;
  lines.forEach((line, index) => ctx.fillText(line, xPx, topPx + index * stepPx));
}

function layoutTagRows(
  surface,
  items,
  { fontSize, padX, gap, maxWidth, pillHeight, gapY },
) {
  const { ctx } = surface;
  setFont(surface, fontSize);
  const rows = [];
  let row = [];
  let rowWidth = 0;

  items.forEach((item) => {
    const text = typeof item === 'string' ? item : item.text ?? '';
    const width = ctx.measureText(text).width / surface.ppu + padX * 2;
    if (row.length && rowWidth + gap + width > maxWidth) {
      rows.push({ items: row, width: rowWidth });
      row = [];
      rowWidth = 0;
    }
    if (row.length) rowWidth += gap;
    row.push({ text, width, x: rowWidth, url: typeof item === 'object' ? item.url : undefined });
    rowWidth += width;
  });
  if (row.length) rows.push({ items: row, width: rowWidth });

  const height = rows.length
    ? rows.length * pillHeight + (rows.length - 1) * gapY
    : 0;
  return { rows, height, fontSize, padX, pillHeight, gapY };
}

function drawTagRows(surface, tagLayout, { x, top, textColor, borderColor }) {
  const { ctx } = surface;
  setFont(surface, tagLayout.fontSize);
  const links = [];
  const lineWidthPx = Math.max(1, 0.006 * surface.ppu);

  tagLayout.rows.forEach((row, rowIndex) => {
    const rowTop = top - rowIndex * (tagLayout.pillHeight + tagLayout.gapY);
    row.items.forEach((pill) => {
      const pillLeft = x + pill.x;
      const xPx = toCanvasX(surface, pillLeft);
      const yTopPx = toCanvasTopY(surface, rowTop);
      const wPx = Math.max(1, Math.round(pill.width * surface.ppu));
      const hPx = Math.max(1, Math.round(tagLayout.pillHeight * surface.ppu));

      roundedRectPath(ctx, xPx, yTopPx, wPx, hPx, hPx * 0.28);
      ctx.fillStyle = 'rgba(208, 128, 64, 0.12)';
      ctx.fill();
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = lineWidthPx;
      ctx.stroke();

      ctx.fillStyle = textColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        pill.text,
        toCanvasX(surface, pillLeft + tagLayout.padX),
        toCanvasTopY(surface, rowTop - tagLayout.pillHeight / 2),
      );

      if (pill.url) {
        links.push({
          url: pill.url,
          x: pillLeft + pill.width / 2,
          y: rowTop - tagLayout.pillHeight / 2,
          width: pill.width,
          height: tagLayout.pillHeight,
        });
      }
    });
  });

  return links;
}

// ---------- 工作经历牌 ----------

function bakeWorkBoard(entry, station) {
  const style = getStationStyle('work');
  const surface = createSurface(style, style.pxPerUnit);
  const { width, height } = style;
  const padX = 0.05;
  const left = -width / 2 + padX;
  const maxWidth = width - padX * 2;
  const top = height / 2 - 0.045;

  const headlineHeight = drawTextBlock(surface, {
    text: `${station.order}  ${entry.title}`,
    x: left,
    top,
    fontSize: 0.118,
    maxWidth,
    lineHeight: 1.2,
    color: COLORS.text,
    outline: 0.05,
  });

  let cursor = top - headlineHeight - 0.015;
  const subline = [formatEntryPeriod(entry), entry.org, entry.role].filter(Boolean).join('  ·  ');
  const sublineHeight = drawTextBlock(surface, {
    text: subline,
    x: left,
    top: cursor,
    fontSize: 0.052,
    maxWidth,
    lineHeight: 1.35,
    color: COLORS.muted,
    outline: 0.03,
  });
  cursor -= sublineHeight + 0.035;

  drawDivider(surface, { left, width: maxWidth, y: cursor });
  const bodyTop = cursor - 0.03;

  const stack = entry.stack ?? [];
  const tagLayout = stack.length
    ? layoutTagRows(surface, stack, {
        fontSize: 0.038,
        padX: 0.022,
        gap: 0.016,
        maxWidth,
        pillHeight: 0.07,
        gapY: 0.016,
      })
    : null;
  const tagBottom = -height / 2 + 0.05;
  const tagTop = tagBottom + (tagLayout?.height ?? 0);
  const bodyBottom = tagLayout ? tagTop + 0.035 : -height / 2 + 0.05;
  const availableHeight = bodyTop - bodyBottom;

  const bullets = (entry.bullets ?? []).map((bullet) => bullet.text);
  const fitted = fitBulletLines(surface, bullets, {
    maxWidth,
    lineHeight: 1.45,
    startFont: 0.056,
    minFont: 0.03,
    availableHeight,
  });
  if (!fitted) {
    throw new Error(
      `[resume-bake] 工作站点 ${entry.id}（${entry.title}）内容过多，牌面放不下，请精简成果或技术栈`,
    );
  }

  drawPresetLines(surface, fitted.lines, {
    x: left,
    top: bodyTop,
    fontSize: fitted.fontSize,
    lineHeight: 1.45,
    color: COLORS.body,
  });

  if (tagLayout) {
    drawTagRows(surface, tagLayout, {
      x: left,
      top: tagTop,
      textColor: COLORS.muted,
      borderColor: COLORS.divider,
    });
  }

  return finishBoard(surface, boardFileForKey(BOARD_KEY.station(entry.id)), 'station-work');
}

// ---------- 项目经历牌 ----------

function layoutTextSection(surface, spec, width, scale) {
  const fontSize = spec.fontSize * scale;
  const labelSize = (spec.labelSize ?? 0.05) * scale;
  const lineHeight = spec.lineHeight ?? 1.4;
  const prefix = spec.prefix ?? '';
  const { ctx } = surface;

  setFont(surface, fontSize);
  const maxWidthPx = width * surface.ppu;
  const lines = [];
  (spec.items ?? []).forEach((item) => {
    if (!item) return;
    lines.push(
      ...wrapText(`${prefix}${item}`, maxWidthPx, (str) => ctx.measureText(str).width),
    );
  });

  const labelHeight = spec.label ? labelSize * 1.2 : 0;
  const gapAfterLabel = spec.label && lines.length ? 0.018 * scale : 0;
  const textHeight = lines.length * lineHeight * fontSize;
  return {
    kind: 'text',
    label: spec.label,
    labelSize,
    labelHeight,
    gapAfterLabel,
    lines,
    fontSize,
    lineHeight,
    height: labelHeight + gapAfterLabel + textHeight,
  };
}

function layoutTagSection(surface, spec, width, scale) {
  const labelSize = (spec.labelSize ?? 0.05) * scale;
  const rows = layoutTagRows(surface, spec.items ?? [], {
    fontSize: spec.fontSize * scale,
    padX: spec.padX,
    gap: spec.gap,
    maxWidth: width,
    pillHeight: spec.pillHeight * scale,
    gapY: spec.gapY * scale,
  });
  const labelHeight = spec.label ? labelSize * 1.2 : 0;
  const gapAfterLabel = spec.label && rows.rows.length ? 0.018 * scale : 0;
  return {
    kind: 'tags',
    style: spec.style ?? 'tags',
    label: spec.label,
    labelSize,
    labelHeight,
    gapAfterLabel,
    rows,
    height: labelHeight + gapAfterLabel + rows.height,
  };
}

function buildSectionColumn(surface, specs, width, scale, sectionGap) {
  const blocks = specs.map((spec) =>
    spec.kind === 'tags'
      ? layoutTagSection(surface, spec, width, scale)
      : layoutTextSection(surface, spec, width, scale),
  );
  const totalHeight =
    blocks.reduce((sum, block) => sum + block.height, 0) +
    Math.max(0, blocks.length - 1) * sectionGap;
  return { blocks, totalHeight };
}

function drawSectionColumn(
  surface,
  column,
  { x, top, sectionGap, labelColor, textColor, stackColor, stackBorder, linkColor, linkBorder },
) {
  let cursor = top;
  const links = [];

  column.blocks.forEach((block, index) => {
    if (block.kind === 'tags') {
      if (block.label) {
        cursor -= drawTextBlock(surface, {
          text: block.label,
          x,
          top: cursor,
          fontSize: block.labelSize,
          maxWidth: 2,
          lineHeight: 1.2,
          color: labelColor,
          outline: 0.015,
        });
        cursor -= block.gapAfterLabel;
      }
      const isLink = block.style === 'links';
      const rects = drawTagRows(surface, block.rows, {
        x,
        top: cursor,
        textColor: isLink ? linkColor : stackColor,
        borderColor: isLink ? linkBorder : stackBorder,
      });
      links.push(...rects);
      cursor -= block.rows.height;
    } else {
      if (block.label) {
        cursor -= drawTextBlock(surface, {
          text: block.label,
          x,
          top: cursor,
          fontSize: block.labelSize,
          maxWidth: 2,
          lineHeight: 1.2,
          color: labelColor,
          outline: 0.015,
        });
        cursor -= block.gapAfterLabel;
      }
      drawPresetLines(surface, block.lines, {
        x,
        top: cursor,
        fontSize: block.fontSize,
        lineHeight: block.lineHeight,
        color: textColor,
      });
      cursor -= block.lines.length * block.lineHeight * block.fontSize;
    }

    if (index < column.blocks.length - 1) cursor -= sectionGap;
  });

  return links;
}

function bakeProjectBoard(entry, station) {
  const style = getStationStyle('project');
  const surface = createSurface(style, style.pxPerUnit);
  const { width, height } = style;
  const padX = 0.14;
  const left = -width / 2 + padX;
  const contentWidth = width - padX * 2;
  const top = height / 2 - 0.13;

  const headlineHeight = drawTextBlock(surface, {
    text: `${station.order}  ${entry.title}`,
    x: left,
    top,
    fontSize: 0.14,
    maxWidth: contentWidth,
    lineHeight: 1.2,
    color: COLORS.text,
    outline: 0.05,
  });

  let cursor = top - headlineHeight - 0.015;
  const subline = [formatEntryPeriod(entry), entry.org, entry.role].filter(Boolean).join('  ·  ');
  const sublineHeight = drawTextBlock(surface, {
    text: subline,
    x: left,
    top: cursor,
    fontSize: 0.055,
    maxWidth: contentWidth,
    lineHeight: 1.35,
    color: COLORS.muted,
    outline: 0.025,
  });
  cursor -= sublineHeight + 0.04;

  drawDivider(surface, { left, width: contentWidth, y: cursor });
  const bodyTop = cursor - 0.045;
  const bodyBottom = -height / 2 + 0.12;
  const bodyHeight = bodyTop - bodyBottom;

  const columnGap = 0.16;
  const leftWidth = 1.16;
  const rightWidth = contentWidth - leftWidth - columnGap;
  const rightX = left + leftWidth + columnGap;

  const leftSpecs = [
    {
      kind: 'text',
      label: '问题',
      items: entry.problem ? [entry.problem] : [],
      fontSize: 0.062,
      lineHeight: 1.45,
      prefix: '',
    },
    {
      kind: 'text',
      label: '关键取舍',
      items: entry.decisions ?? [],
      fontSize: 0.055,
      lineHeight: 1.4,
      prefix: '· ',
    },
  ];

  const rightSpecs = [
    {
      kind: 'text',
      label: '结果',
      items: entry.results ?? [],
      fontSize: 0.058,
      lineHeight: 1.4,
      prefix: '· ',
    },
  ];
  if (entry.stack?.length) {
    rightSpecs.push({
      kind: 'tags',
      style: 'tags',
      label: '技术栈',
      items: entry.stack,
      fontSize: 0.038,
      padX: 0.019,
      gap: 0.014,
      pillHeight: 0.066,
      gapY: 0.014,
    });
  }
  if (entry.links?.length) {
    rightSpecs.push({
      kind: 'tags',
      style: 'links',
      label: '项目链接',
      items: entry.links.map((link) => ({ text: `${link.label} ↗`, url: link.url })),
      fontSize: 0.038,
      padX: 0.019,
      gap: 0.014,
      pillHeight: 0.066,
      gapY: 0.014,
    });
  }

  let chosen = null;
  for (let scale = 1; scale >= 0.7; scale -= 0.04) {
    const sectionGap = 0.045 * scale;
    const leftColumn = buildSectionColumn(surface, leftSpecs, leftWidth, scale, sectionGap);
    const rightColumn = buildSectionColumn(surface, rightSpecs, rightWidth, scale, sectionGap);
    if (
      leftColumn.totalHeight <= bodyHeight + 1e-6 &&
      rightColumn.totalHeight <= bodyHeight + 1e-6
    ) {
      chosen = { scale, sectionGap, leftColumn, rightColumn };
      break;
    }
  }

  if (!chosen) {
    throw new Error(
      `[resume-bake] 项目站点 ${entry.id}（${entry.title}）内容过多，展示牌放不下，请精简问题/取舍/结果或技术栈`,
    );
  }

  const leftLinks = drawSectionColumn(surface, chosen.leftColumn, {
    x: left,
    top: bodyTop,
    sectionGap: chosen.sectionGap,
    labelColor: COLORS.label,
    textColor: COLORS.body,
    stackColor: COLORS.muted,
    stackBorder: COLORS.divider,
    linkColor: COLORS.text,
    linkBorder: COLORS.copper,
  });
  const rightLinks = drawSectionColumn(surface, chosen.rightColumn, {
    x: rightX,
    top: bodyTop,
    sectionGap: chosen.sectionGap,
    labelColor: COLORS.label,
    textColor: COLORS.body,
    stackColor: COLORS.muted,
    stackBorder: COLORS.divider,
    linkColor: COLORS.text,
    linkBorder: COLORS.copper,
  });

  return finishBoard(surface, boardFileForKey(BOARD_KEY.station(entry.id)), 'station-project', {
    links: [...leftLinks, ...rightLinks],
  });
}

// ---------- 教育经历牌 ----------

function bakeEducationBoard(entry, station) {
  const style = getStationStyle('edu');
  const surface = createSurface(style, style.pxPerUnit);
  const { width, height } = style;
  const padX = 0.05;
  const left = -width / 2 + padX;
  const maxWidth = width - padX * 2;
  const top = height / 2 - 0.045;

  const headlineHeight = drawTextBlock(surface, {
    text: `${station.order}  ${entry.org}`,
    x: left,
    top,
    fontSize: 0.13,
    maxWidth,
    lineHeight: 1.2,
    color: COLORS.text,
    outline: 0.05,
  });

  let cursor = top - headlineHeight - 0.015;
  const subline = [entry.title, formatEntryPeriod(entry)].filter(Boolean).join('  ·  ');
  const sublineHeight = drawTextBlock(surface, {
    text: subline,
    x: left,
    top: cursor,
    fontSize: 0.058,
    maxWidth,
    lineHeight: 1.35,
    color: COLORS.muted,
    outline: 0.03,
  });
  cursor -= sublineHeight + 0.035;

  drawDivider(surface, { left, width: maxWidth, y: cursor });
  const bodyTop = cursor - 0.035;
  const bodyBottom = -height / 2 + 0.055;
  const availableHeight = bodyTop - bodyBottom;

  const bullets = (entry.bullets ?? []).map((bullet) => bullet.text);
  if (bullets.length) {
    const fitted = fitBulletLines(surface, bullets, {
      maxWidth,
      lineHeight: 1.45,
      startFont: 0.066,
      minFont: 0.036,
      availableHeight,
    });
    if (!fitted) {
      throw new Error(
        `[resume-bake] 教育站点 ${entry.id}（${entry.org}）备注内容过多，牌面放不下`,
      );
    }
    // 教育牌只有一条备注，用正文色更突出
    const { lines, fontSize } = fitted;
    drawPresetLines(surface, lines, {
      x: left,
      top: bodyTop,
      fontSize,
      lineHeight: 1.45,
      color: COLORS.body,
    });
  }

  return finishBoard(surface, boardFileForKey(BOARD_KEY.station(entry.id)), 'station-edu');
}

export function bakeStationBoard(entry, station) {
  if (entry.type === 'project') return bakeProjectBoard(entry, station);
  if (entry.type === 'edu') return bakeEducationBoard(entry, station);
  return bakeWorkBoard(entry, station);
}

