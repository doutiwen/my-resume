// 行星抽象基类：轨道、轴倾角、自转、大气/云/环的组装与 hover 联动
//
// ===== 本文件涉及的 three.js 知识点 =====
// 1. 用「场景图层级」代替手写矩阵：group(固定) → pivot(绕 Y 轴旋转=公转)
//    → tiltGroup(x 偏移=轨道半径，z 旋转=轴倾角) → mesh(绕自身 Y 轴自转)。
//    父节点的变换会自动累加到子节点，所以每帧只需改 rotation.y，不必算三角函数。
// 2. MeshStandardNodeMaterial 是 PBR 受光材质，roughness/metalness 决定质感，
//    它的 map 依然是普通贴图接口，颜色空间由渲染器与 texture.colorSpace 决定。
// 3. 透明附件（大气/云/环）一律 depthWrite: false，避免半透明物体互相写入深度产生割裂。
import {
  Group,
  Mesh,
  SphereGeometry,
  MeshStandardNodeMaterial,
  MeshToonNodeMaterial,
  DataTexture,
  RedFormat,
  NearestFilter,
} from 'three/webgpu';
import { texture, vec3, dot, mix } from 'three/tsl';
import { CelestialBody } from './CelestialBody.js';
import { OrbitLine } from '../features/OrbitLine.js';
import { Atmosphere } from '../features/Atmosphere.js';
import { CloudLayer } from '../features/CloudLayer.js';
import { RingSystem } from '../features/RingSystem.js';
import { HoloShell } from '../features/HoloShell.js';
import { orbitalPeriodSeconds, spinAngularSpeed } from '../utils/scales.js';
import { degToRad, damp } from '../utils/math.js';

// ===== 卡通样板：toon 分档光照 + 贴图色阶量化 =====
// 用 3 阶而不是默认两阶：默认模型最暗档是纯黑，行星背光面会整个消失；
// 把最暗档抬到 0.35 相当于自带一点环境光，暗面仍能看出形体。
const TOON_SHADES = [0.35, 0.7, 1.0];
let toonGradientMap = null;

/** 共享的 1D 渐变贴图，所有卡通材质复用同一份 */
function getToonGradientMap() {
  if (!toonGradientMap) {
    const data = new Uint8Array(TOON_SHADES.map((value) => Math.round(value * 255)));
    toonGradientMap = new DataTexture(data, TOON_SHADES.length, 1, RedFormat);
    // 卡通分档必须是硬边，不能让 GPU 做线性插值
    toonGradientMap.minFilter = NearestFilter;
    toonGradientMap.magFilter = NearestFilter;
    toonGradientMap.generateMipmaps = false;
    toonGradientMap.needsUpdate = true;
  }
  return toonGradientMap;
}

/** 把连续色调压成有限色块，再往灰度反方向外推提饱和 */
function applyToonTexture(material, map, { levels = 8, saturation = 1.25 } = {}) {
  const base = texture(map).rgb;
  // 贴图加载时已解码到线性空间，直接分档会让暗部档位过密、色块整体偏暗；
  // 先近似转到 sRGB 域再等距分档，最后转回线性，色块之间的间隔才均匀
  const encoded = base.pow(vec3(0.4545));
  const stepped = encoded.mul(levels).floor().div(levels);
  const decoded = stepped.pow(vec3(2.2));
  const luma = dot(decoded, vec3(0.2126, 0.7152, 0.0722));
  material.colorNode = mix(vec3(luma), decoded, saturation);
}

export class Planet extends CelestialBody {
  constructor(data, ctx) {
    super(data, ctx);
    this.radius = data.display.radius;
    this.orbitRadius = data.display.orbit;
    this.angle = data.display.startAngle ?? 0;
    // 公转角速度由真实公转周期压缩得到，保证“近快远慢”
    this.orbitSpeed = (Math.PI * 2) / orbitalPeriodSeconds(data.real.period);
    this.spinSpeed = spinAngularSpeed(data.real.rotation);
    this.features = {};
    this.hoverAmount = 0;
  }

  /** 子类覆写：不同类别的材质手感（粗糙度/金属度） */
  surfaceStyle() {
    return { roughness: 0.9, metalness: 0.02 };
  }

  /** 子类覆写：不同类别的默认大气/云/环表现，可被数据里的 render 覆盖 */
  categoryDefaults() {
    return { atmosphere: null, clouds: null, ring: null };
  }

  build() {
    const { textures } = this.ctx;
    // 类别默认值 → 数据里的 render 覆盖（浅合并，按 key 逐个替换）
    const render = { ...this.categoryDefaults(), ...(this.data.render || {}) };
    this.orbitBaseOpacity = 0.12;

    // 装配顺序（由外到内）：
    // pivot(公转) → tiltGroup(轨道半径 + 轴倾角) → 本体 / 拾取球 / 大气 / 云 / 环
    // 轨道线挂在最外层 group 上，因此只跟轨道半径有关，不随公转和倾角变化。

    // 公转枢轴：整体绕太阳（原点）旋转
    // 知识点：枢轴自身在原点，把行星放在它 x=轨道半径 的位置，再转 pivot 就是圆周运动
    this.pivot = new Group();
    this.pivot.rotation.y = this.angle;

    // 自转轴倾角组：行星本体、大气、云、环都挂在这里
    // 注意顺序：先平移（x=轨道半径）再倾斜，倾角才会作用在行星自身而不是轨道上
    this.tiltGroup = new Group();
    this.tiltGroup.position.x = this.orbitRadius;
    this.tiltGroup.rotation.z = degToRad(this.data.real.tilt);
    this.pivot.add(this.tiltGroup);

    this.group.add(this.pivot);
    // 行星中心就是倾角组的位置，供屏幕投影使用
    this.anchor = this.tiltGroup;

    // 行星本体
    this.mesh = this.createSurfaceMesh(render);
    this.tiltGroup.add(this.mesh);

    // 全息壳：挂在行星本体下，随自转与 hover 缩放一起动，比例始终贴合球面
    this.features.holo = new HoloShell({ radius: this.radius * 1.018 });
    this.mesh.add(this.features.holo.mesh);

    // 放大后的拾取球
    this.tiltGroup.add(this.createPickTarget(this.radius * 1.9));

    // 大气辉光
    if (render.atmosphere) {
      this.atmosphereBase = render.atmosphere.intensity ?? 0.35;
      this.features.atmosphere = new Atmosphere({
        radius: this.radius * (render.atmosphere.scale ?? 1.06),
        color: render.atmosphere.color ?? this.data.themeColor,
        intensity: this.atmosphereBase,
        power: render.atmosphere.power ?? 3,
      });
      this.tiltGroup.add(this.features.atmosphere.mesh);
    }

    // 云层（目前只有地球）
    const cloudKey = this.data.textures.clouds;
    if (render.clouds && cloudKey && textures[cloudKey]) {
      this.features.clouds = new CloudLayer({
        // 云层半径略大于地表，避免与球面产生 z-fighting（深度冲突造成的闪烁）
        radius: this.radius * 1.015,
        map: textures[cloudKey],
        spin: this.spinSpeed * 1.15,
      });
      this.tiltGroup.add(this.features.clouds.mesh);
    }

    // 行星环（土星）
    if (render.ring && textures[render.ring.texture]) {
      this.features.ring = new RingSystem({
        inner: this.radius * render.ring.inner,
        outer: this.radius * render.ring.outer,
        map: textures[render.ring.texture],
        opacity: render.ring.opacity ?? 1,
      });
      this.tiltGroup.add(this.features.ring.mesh);
    }

    // 轨道线挂在 group 上，不随公转与倾角变化
    this.features.orbit = new OrbitLine({
      radius: this.orbitRadius,
      color: this.data.themeColor,
      opacity: this.orbitBaseOpacity,
    });
    this.group.add(this.features.orbit.mesh);
  }

  /** 用类别默认材质 + 贴图生成行星本体 */
  createSurfaceMesh(render) {
    const style = this.surfaceStyle();
    const map = this.ctx.textures[this.data.textures.surface];

    // 卡通样板：只有数据里显式配置了 render.toon 的天体走这条路，其余保持写实 PBR
    if (render.toon) {
      const options = typeof render.toon === 'object' ? render.toon : {};
      const material = new MeshToonNodeMaterial({ gradientMap: getToonGradientMap() });
      if (map) applyToonTexture(material, map, options);
      return new Mesh(new SphereGeometry(this.radius, 64, 48), material);
    }

    // 知识点：PBR 材质的粗糙度越高越「哑光」，金属度对岩石/气体行星都接近 0
    const material = new MeshStandardNodeMaterial({
      roughness: style.roughness,
      metalness: style.metalness,
    });
    // NodeMaterial 保留了常规的 map 接口，内部会自动生成 texture 节点
    if (map) material.map = map;

    return new Mesh(new SphereGeometry(this.radius, 64, 48), material);
  }

  update(dt) {
    // 公转受 hover 速度系数控制，自转保持
    // 知识点：这里改的是父节点 pivot 的旋转，子节点（行星、大气、环）会随之整体绕行
    this.angle += this.orbitSpeed * dt * this.speedFactor;
    this.pivot.rotation.y = this.angle;
    // 自转只改本体 mesh，不影响大气/云的独立运动
    this.mesh.rotation.y += this.spinSpeed * dt;
    this.features.clouds?.update(dt);
    this.features.orbit?.update(dt);
  }

  updateHoverState(dt) {
    super.updateHoverState(dt);
    this.hoverAmount = damp(this.hoverAmount, this.hovered ? 1 : 0, 8, dt);
    // hover 时大气与轨道线一起提亮，给出明确的选中反馈
    // 强度/透明度都是 uniform 节点，改 .value 不会触发材质重新编译
    if (this.features.atmosphere) {
      this.features.atmosphere.setIntensity(this.atmosphereBase * (1 + this.hoverAmount * 0.9));
    }
    // 全息壳跟随同一个 hover 阻尼值淡入淡出
    this.features.holo?.setAmount(this.hoverAmount);
    if (this.features.orbit) {
      this.features.orbit.setOpacity(this.orbitBaseOpacity * (1 + this.hoverAmount * 2.4));
      // 能量流同步加速并增亮，hover 时有「充能」反馈
      this.features.orbit.setEnergy(this.hoverAmount);
    }
  }

  /** 轨道线显隐 */
  setOrbitVisible(visible) {
    this.features.orbit?.setVisible(visible);
  }
}
