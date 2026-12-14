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

  // 入场镜头：相机从远处推到默认视角，星空与太阳先点亮，行星按轨道由内向外依次展开
  // 时间轴全部以秒计；任意指针按下或滚轮都会立刻结束入场
  intro: {
    enabled: true,
    fromPosition: [0, 190, 430],
    duration: 2.6,
    fadeDuration: 0.9,
    planetDelay: 0.5,
    planetStagger: 0.18,
    planetDuration: 0.8,
  },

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

  // 空闲自动环绕：无操作一段时间后镜头绕太阳缓慢自转，任何输入立即停下
  // speed 是角速度（弧度/秒），0.07 约等于 90 秒转一圈
  idle: {
    enabled: true,
    delay: 5,
    speed: 0.07,
  },

  // 泛光：阈值只吃太阳与行星边缘光，避免整屏发雾
  // strength 强度、radius 扩散半径（0~1）、threshold 亮度阈值、warpStrength 跳转时的强度
  // threshold 高于行星亮度但低于太阳 HDR（3.2），保证只有恒星泛光
  bloom: { strength: 0.4, radius: 0.5, threshold: 1.2, warpStrength: 1.4 },

  // 后处理：在写实底图上叠「电影镜头」质感
  // anamorphic  变形宽银幕光晕（当前关闭）：它会横向拉丝任何超过阈值的像素，
  //             而为了让它只作用于太阳，曾把太阳 HDR 推到 3.2，代价是日面纹理被冲掉
  // chromatic   色散：strength 强度、scale 径向分级强度、warpStrength 跳转时强度
  // afterImage  残影：damp 每帧保留比例（越高拖尾越长）、warpDamp 跳转时的保留比例
  postfx: {
    anamorphic: { enabled: false, threshold: 1.7, scale: 2.2, samples: 20, color: [0.16, 0.62, 1.0] },
    // 色散只做极轻的边缘色差：轨道线只有 1~2px 宽，强度再高就会被拆成红绿蓝三条
    chromatic: { strength: 0.07, scale: 0.3, warpStrength: 0.9 },
    afterImage: { damp: 0.5, warpDamp: 0.88 },
  },

  // 轨道能量流：segments 每圈亮段数、speed 基础流速（圈/秒）、hoverSpeed 悬停时流速
  orbit: {
    flowSegments: 2,
    flowSpeed: 0.08,
    hoverSpeed: 0.22,
  },

  // 点击行星后的过渡时间（秒）：zoom 为行星放大，pushDelay 为跳转延迟（毫秒）
  transition: { zoom: 0.6, pushDelay: 520 },

  // 星空层配置：数量、半径范围、亮度范围
  // 星点用 HDR 亮度表现大小差异（WebGPU 下点固定 1px，改不了点尺寸）
  stars: [
    { count: 2200, radiusMin: 260, radiusMax: 340, brightnessMin: 0.9, brightnessMax: 1.5 },
    { count: 6000, radiusMin: 420, radiusMax: 620, brightnessMin: 0.6, brightnessMax: 1.1 },
    { count: 4000, radiusMin: 800, radiusMax: 1200, brightnessMin: 0.35, brightnessMax: 0.8 },
  ],

  // 银河背景球半径
  backdropRadius: 6000,
};
