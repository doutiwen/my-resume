import * as THREE from 'three';
import { palette } from './palette';
import { injectWind, tickWind } from './wind';

export { tickWind };

/**
 * 风格材质工厂
 *
 * 思路：
 * 1. 形体用 MeshToonMaterial：漫反射被压缩成 N 阶色块，这是「卡通」的来源；
 * 2. 金属单独用 MeshStandardMaterial：保留真实高光与 IBL 反射，这是「高拟真光影」的来源；
 * 3. 轮廓不靠描边，靠一段注入的暖色 rim（菲涅尔边缘光）；
 * 4. 所有注入的 uniform 都是共享对象，整场改一次即可（色阶步数 / 边缘光开关 / 风向时间）。
 *
 * 注意：注入点用的是 three 内置 chunk（emissivemap_fragment / begin_vertex），
 * 只依赖 vNormal、vViewPosition、normal、totalEmissiveRadiance 这些稳定变量，
 * 不依赖具体光照实现，升级 three 时不易失效。
 */

// 边缘光参数：共享给所有材质
const rimState = {
  color: { value: new THREE.Color(palette.rim) },
  power: { value: 2.2 },
  strength: { value: 0.75 },
  sunDirView: { value: new THREE.Vector3(0, 1, 0) },
  enabled: { value: 1 },
};

// 色阶贴图按步数缓存，切换步数时不重新生成纹理
const gradientCache = new Map();
// 所有 toon 材质，切换色阶步数时统一换图
const toonMaterials = [];

/**
 * 生成 N 阶色阶贴图
 * 采样坐标是 dot(N,L) * 0.5 + 0.5，所以 0 阶对应的正是背光面。
 * 最低一阶保留 0.2 亮度：暗部靠环境光抬起，又不至于让色阶糊成一片。
 */
export function createGradientMap(steps = 4) {
  if (gradientCache.has(steps)) return gradientCache.get(steps);

  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i += 1) {
    const value = Math.round((0.2 + (i / (steps - 1)) * 0.8) * 255);
    data.set([value, value, value, 255], i * 4);
  }

  const texture = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  gradientCache.set(steps, texture);
  return texture;
}

const RIM_PARS = `
uniform vec3 uRimColor;
uniform float uRimPower;
uniform float uRimStrength;
uniform vec3 uRimSunDir;
uniform float uRimEnabled;
`;

// 把边缘光注入到材质的发光项：不改动漫反射/高光，只叠一层轮廓
function injectRim(shader) {
  shader.uniforms.uRimColor = rimState.color;
  shader.uniforms.uRimPower = rimState.power;
  shader.uniforms.uRimStrength = rimState.strength;
  shader.uniforms.uRimSunDir = rimState.sunDirView;
  shader.uniforms.uRimEnabled = rimState.enabled;

  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${RIM_PARS}`)
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
        vec3 rimViewDir = normalize( vViewPosition );
        float rimFresnel = 1.0 - clamp( dot( normal, rimViewDir ), 0.0, 1.0 );
        // 只在朝向太阳的一侧加强，避免整圈发亮像塑料
        float rimSunSide = clamp( dot( normal, uRimSunDir ), 0.0, 1.0 );
        totalEmissiveRadiance += uRimColor * pow( rimFresnel, uRimPower ) * uRimStrength
          * mix( 0.28, 1.0, rimSunSide ) * uRimEnabled;
      `,
    );
}

// 卡通材质：木、石、布、地面都用它
export function makeToon(color, options = {}) {
  const { steps = 4, ...rest } = options;
  const material = new THREE.MeshToonMaterial({
    color,
    gradientMap: createGradientMap(steps),
    ...rest,
  });
  material.onBeforeCompile = injectRim;
  toonMaterials.push(material);
  return material;
}

// 金属材质：铜轨、灯架、五金件
export function makeMetal(color, options = {}) {
  const material = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.9,
    roughness: 0.3,
    envMapIntensity: 1.0,
    ...options,
  });
  material.onBeforeCompile = injectRim;
  return material;
}

// 自发光材质：灯笼、指示灯，靠后期泛光溢出一点点
export function makeGlow(color, intensity = 2.4) {
  return new THREE.MeshStandardMaterial({
    color: '#2A1B12',
    emissive: new THREE.Color(color),
    emissiveIntensity: intensity,
    roughness: 0.6,
    metalness: 0,
  });
}

/**
 * 带风摆的卡通材质（草、树冠、灌木共用）
 * @param {string} color
 * @param {{ base: number, span: number, amplitude: number, speed?: number, doubleSide?: boolean }} wind
 */
export function makeSwayingToon(color, wind) {
  const material = new THREE.MeshToonMaterial({
    color,
    gradientMap: createGradientMap(4),
    side: wind.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });

  material.onBeforeCompile = (shader) => {
    injectRim(shader);
    injectWind(shader, wind);
  };

  toonMaterials.push(material);
  return material;
}

// 草叶材质：草簇高度约 0.42，摆幅给得明显一点才看得出「风吹」
export function makeGrass(color = palette.grass) {
  return makeSwayingToon(color, {
    base: 0,
    span: 0.42,
    amplitude: 0.78,
    speed: 1.25,
    doubleSide: true,
  });
}

/**
 * 把世界空间的太阳方向转到视图空间，供边缘光判断「受光侧」
 * 相机每帧移动时调用一次即可，所有材质共享同一个 uniform
 */
export function syncSunDirection(camera, sunDirWorld) {
  rimState.sunDirView.value
    .copy(sunDirWorld)
    .transformDirection(camera.matrixWorldInverse)
    .normalize();
}

export function setRimEnabled(enabled) {
  rimState.enabled.value = enabled ? 1 : 0;
}

export function setRimStrength(strength) {
  rimState.strength.value = strength;
}

// 切换色阶步数：只换贴图引用，不重建材质
export function setGradientSteps(steps) {
  const map = createGradientMap(steps);
  toonMaterials.forEach((material) => {
    material.gradientMap = map;
    material.needsUpdate = true;
  });
}
