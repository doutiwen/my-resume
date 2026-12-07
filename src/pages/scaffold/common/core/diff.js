// 变更对比：切换选项时，算出文件级增删改，并对修改文件做行级 diff
// 行级 diff 使用 LCS，生成文件都很小，不需要引入外部 diff 库。

/**
 * 行级 diff
 * @param {string} previous 旧内容
 * @param {string} next 新内容
 * @returns {Array<{type: 'same'|'add'|'del', text: string}>}
 */
export function diffLines(previous, next) {
  const oldLines = String(previous ?? '').split('\n');
  const newLines = String(next ?? '').split('\n');
  const oldCount = oldLines.length;
  const newCount = newLines.length;

  // dp[i][j] 表示 old[i..] 与 new[j..] 的最长公共子序列长度
  const dp = Array.from({ length: oldCount + 1 }, () => new Uint32Array(newCount + 1));
  for (let i = oldCount - 1; i >= 0; i -= 1) {
    for (let j = newCount - 1; j >= 0; j -= 1) {
      dp[i][j] = oldLines[i] === newLines[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < oldCount && j < newCount) {
    if (oldLines[i] === newLines[j]) {
      ops.push({ type: 'same', text: oldLines[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'del', text: oldLines[i] });
      i += 1;
    } else {
      ops.push({ type: 'add', text: newLines[j] });
      j += 1;
    }
  }
  while (i < oldCount) {
    ops.push({ type: 'del', text: oldLines[i] });
    i += 1;
  }
  while (j < newCount) {
    ops.push({ type: 'add', text: newLines[j] });
    j += 1;
  }

  return ops;
}

// 只保留变更行附近的上下文，把连续变更合并成 hunk
function groupHunks(ops, context = 3) {
  const changedIndexes = ops
    .map((op, index) => (op.type === 'same' ? -1 : index))
    .filter((index) => index >= 0);

  if (!changedIndexes.length) return [];

  const ranges = [];
  let start = Math.max(0, changedIndexes[0] - context);
  let end = Math.min(ops.length - 1, changedIndexes[0] + context);

  for (let index = 1; index < changedIndexes.length; index += 1) {
    const current = changedIndexes[index];
    if (current - context <= end + 1) {
      end = Math.min(ops.length - 1, current + context);
    } else {
      ranges.push([start, end]);
      start = Math.max(0, current - context);
      end = Math.min(ops.length - 1, current + context);
    }
  }
  ranges.push([start, end]);

  return ranges.map(([from, to]) => {
    // 计算该 hunk 在原文件与新文件中的起始行号
    let oldStart = 1;
    let newStart = 1;
    for (let index = 0; index < from; index += 1) {
      if (ops[index].type !== 'add') oldStart += 1;
      if (ops[index].type !== 'del') newStart += 1;
    }
    return {
      oldStart,
      newStart,
      lines: ops.slice(from, to + 1),
    };
  });
}

/**
 * 对比两个项目
 * @returns {{added: Array, removed: Array, modified: Array, statusMap: object, summary: object}}
 */
export function diffProjects(previous, next) {
  const statusMap = {};
  const added = [];
  const removed = [];
  const modified = [];

  if (!previous) {
    next.nodes.forEach((node) => {
      statusMap[node.path] = 'A';
      added.push({ path: node.path, node, content: node.content });
    });
    return {
      added,
      removed,
      modified,
      statusMap,
      summary: {
        added: added.length,
        removed: 0,
        modified: 0,
        addedLines: added.reduce((sum, item) => sum + String(item.content).split('\n').length, 0),
        removedLines: 0,
      },
    };
  }

  const previousMap = new Map(previous.nodes.map((node) => [node.path, node]));
  const nextMap = new Map(next.nodes.map((node) => [node.path, node]));

  nextMap.forEach((node, path) => {
    if (!previousMap.has(path)) {
      statusMap[path] = 'A';
      added.push({ path, node, content: node.content });
      return;
    }
    const oldNode = previousMap.get(path);
    if (oldNode.content !== node.content) {
      statusMap[path] = 'M';
      const hunks = groupHunks(diffLines(oldNode.content, node.content));
      modified.push({
        path,
        node,
        previous: oldNode,
        hunks,
        addedLines: hunks.reduce(
          (sum, hunk) => sum + hunk.lines.filter((line) => line.type === 'add').length,
          0,
        ),
        removedLines: hunks.reduce(
          (sum, hunk) => sum + hunk.lines.filter((line) => line.type === 'del').length,
          0,
        ),
      });
    }
  });

  previousMap.forEach((node, path) => {
    if (!nextMap.has(path)) {
      statusMap[path] = 'D';
      removed.push({ path, node, content: node.content });
    }
  });

  return {
    added,
    removed,
    modified,
    statusMap,
    summary: {
      added: added.length,
      removed: removed.length,
      modified: modified.length,
      addedLines: modified.reduce((sum, item) => sum + item.addedLines, 0)
        + added.reduce((sum, item) => sum + String(item.content).split('\n').length, 0),
      removedLines: modified.reduce((sum, item) => sum + item.removedLines, 0)
        + removed.reduce((sum, item) => sum + String(item.content).split('\n').length, 0),
    },
  };
}
