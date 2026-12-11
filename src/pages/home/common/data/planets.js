// 天体视觉数据：只服务 3D 渲染与轨道推导，不再承载页面文案。
// 项目信息（名称 / 简介 / 标签 / 指标）统一放在 projects.js，信息卡与目录都从那里读取。
//
// ===== 一条天体数据的结构 =====
// {
//   id          唯一标识，同时作为场景节点 name，并与 projects.js 的 key 对应
//   category    决定用哪个类渲染：'star' | 'terrestrial' | 'gasGiant' | 'iceGiant'
//   real        轨道 / 自转推导参数：period(天) / rotation(天，负=逆行) / tilt(°)
//               只参与速度与倾角计算，不进入信息卡
//   display     画面参数：radius 视觉半径 / orbit 视觉轨道半径 / startAngle 初始相位(弧度)
//   themeColor  主色：大气辉光、轨道线、点击后的全屏遮罩都取它
//   textures    { surface: 贴图键, clouds?: 贴图键 }，键名对应 TEXTURE_FILES
//   render      可选，覆盖类别默认表现（见 Planet.categoryDefaults）
//   page        null 或 { path }：只负责“能不能点、点去哪里”；展示文案在 projects.js
// }
//
// ===== 数据流 =====
// 本文件 → bodies/index.js 工厂 → Planet.build() 读 display / render / textures 建 3D
// projects.js → index.vue 渲染信息卡；planet.id 是两边的关联键
// 新增天体：在 PLANETS 里加一条，并在 projects.js 里补同 id 的项目信息。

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

/** 恒星：本场景只有太阳；暂不映射项目 */
export const SUN = {
  id: 'sun',
  category: 'star',
  display: { radius: 6 },
  themeColor: '#ffb347',
  textures: { surface: 'sun' },
  page: null,
};

/**
 * 八大行星
 * real：period 公转周期(天)、rotation 自转周期(天，负值逆行)、tilt 轴倾角(°)
 * display：radius 视觉半径、orbit 视觉轨道半径、startAngle 初始相位(弧度)
 * render：留空则使用所属类别的默认表现（大气/云/环）
 */
export const PLANETS = [
  {
    id: 'mercury',
    category: 'terrestrial',
    real: { period: 87.97, rotation: 58.65, tilt: 0.03 },
    display: { radius: 0.95, orbit: 13, startAngle: 0.4 },
    themeColor: '#9c9186',
    textures: { surface: 'mercury' },
    // 低代码工作台：拖拽搭页、数据驱动、零依赖导出
    page: { path: '/lowCode' },
  },
  {
    id: 'venus',
    category: 'terrestrial',
    real: { period: 224.7, rotation: -243.02, tilt: 177.36 },
    display: { radius: 1.35, orbit: 17, startAngle: 2.1 },
    themeColor: '#e6c88c',
    textures: { surface: 'venus' },
    // 个人简介页
    page: { path: '/txtResume' },
  },
  {
    id: 'earth',
    category: 'terrestrial',
    real: { period: 365.26, rotation: 0.997, tilt: 23.44 },
    display: { radius: 1.45, orbit: 21.5, startAngle: 4.1 },
    themeColor: '#4b8fd6',
    textures: { surface: 'earth', clouds: 'earthClouds' },
    render: { clouds: true },
    // 3D 智慧园区页
    page: { path: '/3D' },
  },
  {
    id: 'mars',
    category: 'terrestrial',
    real: { period: 686.98, rotation: 1.026, tilt: 25.19 },
    display: { radius: 1.05, orbit: 26, startAngle: 5.6 },
    themeColor: '#c1552e',
    textures: { surface: 'mars' },
    // 数据大屏页
    page: { path: '/bigScreen' },
  },
  {
    id: 'jupiter',
    category: 'gasGiant',
    real: { period: 4332.59, rotation: 0.414, tilt: 3.13 },
    display: { radius: 4.3, orbit: 36, startAngle: 1.2 },
    themeColor: '#d8b98b',
    textures: { surface: 'jupiter' },
    // 卡通样板：toon 分档光照 + 贴图色阶量化，先只在木星上试水
    render: { toon: { levels: 8, saturation: 1.3 } },
    // GIS 地图页
    page: { path: '/gisMap' },
  },
  {
    id: 'saturn',
    category: 'gasGiant',
    real: { period: 10759.22, rotation: 0.444, tilt: 26.73 },
    display: { radius: 3.7, orbit: 46, startAngle: 3.4 },
    themeColor: '#e6d6a3',
    textures: { surface: 'saturn' },
    render: { ring: { inner: 1.4, outer: 2.35, texture: 'saturnRing', opacity: 0.95 } },
    page: null,
  },
  {
    id: 'uranus',
    category: 'iceGiant',
    real: { period: 30688.5, rotation: -0.718, tilt: 97.77 },
    display: { radius: 2.45, orbit: 56, startAngle: 5.1 },
    themeColor: '#8fd6e0',
    textures: { surface: 'uranus' },
    // 坦克大战页
    page: { path: '/tankGame' },
  },
  {
    id: 'neptune',
    category: 'iceGiant',
    real: { period: 60182, rotation: 0.671, tilt: 28.32 },
    display: { radius: 2.35, orbit: 65, startAngle: 0.9 },
    themeColor: '#4a6fd4',
    textures: { surface: 'neptune' },
    // 在线脚手架配置台
    page: { path: '/scaffold' },
  },
];
