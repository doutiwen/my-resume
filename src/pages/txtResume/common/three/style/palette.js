/**
 * 0A 风格样张色板（黄昏侧光）
 *
 * 约定：场景代码只引用语义名，不写死色值；调风格只改这一份。
 * 色阶数量由 materials.js 的 gradientMap 控制，这里只管色相与明度关系。
 */
export const palette = {
  // 天空三段：天顶 → 中天 → 地平线，落差决定「黄昏」还是「正午」
  skyTop: '#17456E',
  skyMid: '#4F82AE',
  skyHorizon: '#E8963F',
  sunGlow: '#FFD08A',

  // 大气与光照
  fog: '#C6B39B',
  sunLight: '#FFD9B0',
  skyLight: '#7FA8CE',
  groundBounce: '#6E5136',
  rim: '#FFD2A0',

  // 材质语义色
  wood: '#A6764A',
  woodDark: '#5B3F27',
  plank: '#96704A',
  leaf: '#4E6B34',
  leafDark: '#3B5528',
  leafLight: '#6E8C49',
  stone: '#A79F8B',
  stoneDark: '#6E6858',
  copper: '#D08040',
  cloth: '#DCC79E',
  grass: '#5F7F3A',
  grassDark: '#3F5A2B',
  grassLight: '#7E9A4C',
  dirt: '#7E5F3C',
  hillDark: '#4E6478',
  hill: '#6C849C',
  hillFar: '#93A9BC',
  panel: '#171310',
  accent: '#C8553D',
};

// 预览页展示用的色板顺序
export const swatchList = [
  { name: '天顶', color: palette.skyTop },
  { name: '中天', color: palette.skyMid },
  { name: '地平线', color: palette.skyHorizon },
  { name: '主光', color: palette.sunLight },
  { name: '天光', color: palette.skyLight },
  { name: '石材', color: palette.stone },
  { name: '木', color: palette.wood },
  { name: '铜', color: palette.copper },
  { name: '草', color: palette.grass },
  { name: '强调', color: palette.accent },
];
