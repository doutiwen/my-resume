/**
 * 中文断行工具（纯函数，构建期牌面烘焙使用，可单测）
 *
 * 西文按空格断词，中文没有空格，只能按「字宽累加」断行，并处理两条排版禁则：
 * 1. 行首禁则：句号、逗号、右括号等不能出现在行首，遇到时把前一个字一起挪到下一行；
 * 2. 行尾禁则：左括号、左引号等不能留在行尾。
 *
 * 同时把连续的 ASCII 字母/数字/符号当成一个整体（token），避免 "LCP" 被拆成 L/C/P。
 */

const NO_START = '，。、；：？！）】》」』’”%…,.;:?!)]}·';
const NO_END = '（【《「『‘“([{';

// 把字符串切成排版单元：连续的 ASCII 可视字符算一个 token，其余按字切开
export function tokenize(text) {
  const tokens = [];
  let buffer = '';
  const flush = () => {
    if (buffer) {
      tokens.push(buffer);
      buffer = '';
    }
  };

  Array.from(text).forEach((char) => {
    if (/[0-9A-Za-z._+-]/.test(char)) {
      buffer += char;
    } else {
      flush();
      tokens.push(char);
    }
  });
  flush();
  return tokens;
}

/**
 * 断行主函数
 * @param {string} text 原始文本，可含 \n
 * @param {number} maxWidth 行宽（单位任意，只要与 measure 一致）
 * @param {(str: string) => number} measure 度量函数
 * @returns {string[]} 每行文本
 */
export function wrapText(text, maxWidth, measure) {
  const lines = [];

  String(text)
    .split('\n')
    .forEach((paragraph) => {
      if (!paragraph) {
        lines.push('');
        return;
      }

      const tokens = tokenize(paragraph);
      let line = '';

      tokens.forEach((token) => {
        const next = line + token;

        if (!line || measure(next) <= maxWidth) {
          line = next;
          return;
        }

        // 行首禁则：把上一行最后一个字带下来，避免标点顶到行首
        if (NO_START.includes(token) && Array.from(line).length > 1) {
          const chars = Array.from(line);
          const carried = chars.pop();
          lines.push(chars.join(''));
          line = carried + token;
          return;
        }

        // 行尾禁则：左括号留在上一行会很难看，直接一并下移
        const lastChar = Array.from(line).slice(-1)[0];
        if (NO_END.includes(lastChar) && Array.from(line).length > 1) {
          const chars = Array.from(line);
          chars.pop();
          lines.push(chars.join(''));
          line = lastChar + token;
          return;
        }

        lines.push(line);
        line = token;
      });

      if (line) lines.push(line);
    });

  return lines;
}
