// 太阳系首页的全局可调参数，调整手感优先改这里
//
// 参数与 three.js 概念的对应关系：
// - camera：PerspectiveCamera 的 fov / near / far，以及 OrbitControls 的缩放与俯仰限制
// - bloom：泛光阈值。只有亮度高于 threshold 的像素才会发光，所以太阳（HDR）发光、行星不发光
// - stars：星点是 HDR 亮度，超过阈值的会更亮更「炸」，这是 WebGPU 下点只有 1px 时的替代方案

export const CONFIG = {
  // 行星贴图目录（对应 public/textures/solar）
  textureBase: '/textures/solar/',

  // 时间倍速范围
  timeScale: { min: 0.2, max: 3, default: 1 },

  camera: {
    fov: 50,
    // near 太小会浪费深度精度，太大则近处会被裁掉；far 覆盖背景球即可
    near: 0.5,
    far: 20000,
    // 初始视角：略俯视黄道面，确保八颗行星都在画面内
    position: [0, 55, 125],
    minDistance: 10,
    maxDistance: 300,
    // 限制俯仰角，避免镜头翻到黄道面下方（π/2 为正上方）
    maxPolarAngle: Math.PI * 0.48,
    damping: 0.06,
  },

  // 泛光：阈值只吃太阳与行星边缘光，避免整屏发雾
  // strength 强度、radius 扩散半径（0~1）、threshold 亮度阈值、warpStrength 跳转时的强度
  bloom: { strength: 0.55, radius: 0.5, threshold: 0.85, warpStrength: 1.6 },

  // 点击行星后的过渡时间（秒）：zoom 为行星放大，pushDelay 为跳转延迟（毫秒）
  transition: { zoom: 0.6, pushDelay: 520 },

  // 星空层配置：数量、半径范围、亮度范围
  stars: [
    { count: 2200, radiusMin: 260, radiusMax: 340, brightnessMin: 1.1, brightnessMax: 2.2 },
    { count: 6000, radiusMin: 420, radiusMax: 620, brightnessMin: 0.7, brightnessMax: 1.5 },
    { count: 4000, radiusMin: 800, radiusMax: 1200, brightnessMin: 0.4, brightnessMax: 1.0 },
  ],

  // 银河背景球半径
  backdropRadius: 6000,
};
