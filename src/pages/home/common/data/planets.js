// 天体数据：真实天文参数（展示用）+ 显示参数（画面用）+ 页面映射
// 想换“点行星跳哪一页”，只改每条的 page 字段即可；page 为 null 表示敬请期待
//
// ===== 一条天体数据的结构 =====
// {
//   id          唯一标识，同时作为场景节点的 name
//   name/enName 中文名 / 英文名，信息卡展示
//   category    决定用哪个类渲染：'star' | 'terrestrial' | 'gasGiant' | 'iceGiant'
//   real        真实天文参数，只用于信息卡文案与速度推导，不参与几何尺寸
//               a(AU) / period(天) / rotation(天，负=逆行) / tilt(°) / radius(km) / moons
//   display     画面参数，直接决定 Three 里的尺寸
//               radius 视觉半径 / orbit 视觉轨道半径 / startAngle 初始相位(弧度)
//   themeColor  主色：大气辉光、轨道线、点击后的全屏遮罩都取它
//   textures    { surface: 贴图键, clouds?: 贴图键 }，键名对应下面的 TEXTURE_FILES
//   render      可选，覆盖类别默认表现（见 Planet.categoryDefaults）
//               atmosphere: { scale: 相对本体半径, color, intensity, power }
//               clouds: true            // 是否叠加云层
//               ring: { inner, outer }  // 内外半径相对本体的倍数，另带 texture / opacity
//   page        null 或 { path, title, desc }，点击后跳转的目标
//   description 信息卡里的一句话简介
// }
//
// ===== 数据流 =====
// 本文件 → bodies/index.js 的工厂按 category 选类 → Planet.build() 读 display / render / textures 建 3D
//        → index.vue 直接读 real / page / description 渲染信息卡
// 新增天体只需在 PLANETS 里加一条，category 用已有取值即可，渲染代码不用改。

// 贴图文件名（位于 public/textures/solar）
// 键名被数据里的 textures.* 与 render.ring.texture 引用，改文件名时同步这里即可
export const TEXTURE_FILES = {
  sun: '2k_sun.jpg',
  mercury: '2k_mercury.jpg',
  venus: '2k_venus_surface.jpg',
  earth: '2k_earth_daymap.jpg',
  earthClouds: '2k_earth_clouds.jpg',
  mars: '2k_mars.jpg',
  jupiter: '2k_jupiter.jpg',
  saturn: '2k_saturn.jpg',
  saturnRing: '2k_saturn_ring_alpha.png',
  uranus: '2k_uranus.jpg',
  neptune: '2k_neptune.jpg',
  milkyway: '2k_stars_milky_way.jpg',
};

/** 恒星：本场景只有太阳 */
export const SUN = {
  id: 'sun',
  name: '太阳',
  enName: 'Sun',
  category: 'star',
  real: { radius: 696340, rotation: 25.38 },
  display: { radius: 6 },
  themeColor: '#ffb347',
  textures: { surface: 'sun' },
  description: '太阳系的中心天体，占整个系统质量的 99.86%，靠核聚变发光发热。',
  page: null,
};

/**
 * 八大行星
 * real：a 轨道半长轴(AU)、period 公转周期(天)、rotation 自转周期(天，负值逆行)、tilt 轴倾角(°)、radius 半径(km)、moons 卫星数
 * display：radius 视觉半径、orbit 视觉轨道半径、startAngle 初始相位(弧度)
 * render：留空则使用所属类别的默认表现（大气/云/环）
 */
export const PLANETS = [
  {
    id: 'mercury',
    name: '水星',
    enName: 'Mercury',
    category: 'terrestrial',
    real: { a: 0.39, period: 87.97, rotation: 58.65, tilt: 0.03, radius: 2439.7, moons: 0 },
    display: { radius: 0.95, orbit: 13, startAngle: 0.4 },
    themeColor: '#9c9186',
    textures: { surface: 'mercury' },
    description: '最靠近太阳的岩石行星，几乎没有大气，昼夜温差超过 600℃。',
    // 低代码工作台页：拖拽搭页、数据驱动、零依赖导出
    page: { path: '/lowCode', title: '低代码工作台', desc: '拖拽搭页与零依赖导出' },
  },
  {
    id: 'venus',
    name: '金星',
    enName: 'Venus',
    category: 'terrestrial',
    real: { a: 0.72, period: 224.7, rotation: -243.02, tilt: 177.36, radius: 6051.8, moons: 0 },
    display: { radius: 1.35, orbit: 17, startAngle: 2.1 },
    themeColor: '#e6c88c',
    textures: { surface: 'venus' },
    description: '被浓密的二氧化碳大气包裹，表面温度约 460℃，是太阳系最热的行星。',
    // 个人简介页
    page: { path: '/txtResume', title: '个人简介', desc: '文字版简历与经历' },
  },
  {
    id: 'earth',
    name: '地球',
    enName: 'Earth',
    category: 'terrestrial',
    real: { a: 1.0, period: 365.26, rotation: 0.997, tilt: 23.44, radius: 6371, moons: 1 },
    display: { radius: 1.45, orbit: 21.5, startAngle: 4.1 },
    themeColor: '#4b8fd6',
    textures: { surface: 'earth', clouds: 'earthClouds' },
    description: '目前已知唯一存在生命的行星，71% 的表面被液态水覆盖。',
    render: { clouds: true },
    // 3D 智慧园区页
    page: { path: '/3D', title: '3D 智慧园区', desc: 'Three.js 园区场景与模型' },
  },
  {
    id: 'mars',
    name: '火星',
    enName: 'Mars',
    category: 'terrestrial',
    real: { a: 1.52, period: 686.98, rotation: 1.026, tilt: 25.19, radius: 3389.5, moons: 2 },
    display: { radius: 1.05, orbit: 26, startAngle: 5.6 },
    themeColor: '#c1552e',
    textures: { surface: 'mars' },
    description: '表面富含氧化铁而呈红色，拥有太阳系最高的火山与最长的峡谷。',
    // 数据大屏页
    page: { path: '/bigScreen', title: '数据大屏', desc: '数据中心运维监控大屏' },
  },
  {
    id: 'jupiter',
    name: '木星',
    enName: 'Jupiter',
    category: 'gasGiant',
    real: { a: 5.2, period: 4332.59, rotation: 0.414, tilt: 3.13, radius: 69911, moons: 95 },
    display: { radius: 4.3, orbit: 36, startAngle: 1.2 },
    themeColor: '#d8b98b',
    textures: { surface: 'jupiter' },
    description: '太阳系最大的行星，气态巨行星，大红斑是持续数百年的巨型风暴。',
    // GIS 地图页：OpenLayers 内核 + 挂件 + 工具 + 零依赖空间分析引擎
    page: { path: '/gisMap', title: 'GIS 地图', desc: '空间分析与地图交互' },
  },
  {
    id: 'saturn',
    name: '土星',
    enName: 'Saturn',
    category: 'gasGiant',
    real: { a: 9.58, period: 10759.22, rotation: 0.444, tilt: 26.73, radius: 58232, moons: 146 },
    display: { radius: 3.7, orbit: 46, startAngle: 3.4 },
    themeColor: '#e6d6a3',
    textures: { surface: 'saturn' },
    description: '以壮观的环系统闻名，环主要由冰粒与岩屑组成，平均厚度仅约 10 米。',
    render: { ring: { inner: 1.4, outer: 2.35, texture: 'saturnRing', opacity: 0.95 } },
    page: null,
  },
  {
    id: 'uranus',
    name: '天王星',
    enName: 'Uranus',
    category: 'iceGiant',
    real: { a: 19.2, period: 30688.5, rotation: -0.718, tilt: 97.77, radius: 25362, moons: 28 },
    display: { radius: 2.45, orbit: 56, startAngle: 5.1 },
    themeColor: '#8fd6e0',
    textures: { surface: 'uranus' },
    description: '冰巨星，甲烷吸收红光而呈青蓝色；自转轴几乎躺倒在轨道面上。',
    // 坦克大战页：ECS + WebGPU 斜视角 3D 竞技场
    page: { path: '/tankGame', title: '坦克大战', desc: 'ECS + WebGPU 斜视角 3D 竞技场' },
  },
  {
    id: 'neptune',
    name: '海王星',
    enName: 'Neptune',
    category: 'iceGiant',
    real: { a: 30.05, period: 60182, rotation: 0.671, tilt: 28.32, radius: 24622, moons: 16 },
    display: { radius: 2.35, orbit: 65, startAngle: 0.9 },
    themeColor: '#4a6fd4',
    textures: { surface: 'neptune' },
    description: '距离太阳最远的行星，风速可达 2000 km/h，是太阳系风暴最猛烈的世界。',
    // 在线脚手架配置台：选择技术栈，现场推导工程结构与每个文件的用途
    page: { path: '/scaffold', title: '脚手架配置台', desc: '规则驱动的工程结构推导' },
  },
];
