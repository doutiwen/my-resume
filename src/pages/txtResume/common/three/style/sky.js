import * as THREE from 'three';
import { palette } from './palette';

/**
 * 黄昏天空穹顶
 *
 * 职责：
 * 1. 视觉：三段竖直渐变 + 太阳光晕 + 极淡云带，全部在着色器里算，不依赖任何贴图；
 * 2. 光照：同一份渐变额外导出一张 PMREM 环境贴图，给铜轨与玻璃提供真实反射。
 *
 * 实现细节：环境贴图必须用「不带色调映射」的版本，否则 PMREM 会把 ACES 曲线也烘进去，
 * 反射会整体发灰，所以这里用两份材质、共享同一个几何体。
 */

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize( position );
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

// 主天空片元：输出前做色调映射与色彩空间转换，和场景里其他材质保持同一套输出管线
const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSunGlow;
  uniform vec3 uCloud;
  uniform vec3 uSunDir;
  varying vec3 vDir;

  // 注意：色调映射与色彩空间的「函数声明」由 three 自动拼进片元前缀，
  // 这里只需要在输出处调用对应的 fragment chunk，重复 include 会导致函数重定义。
  #include <common>

  void main() {
    vec3 dir = normalize( vDir );
    float height = clamp( dir.y * 0.5 + 0.5, 0.0, 1.0 );

    // 地平线 → 中天 → 天顶
    vec3 color = mix( uHorizon, uMid, smoothstep( 0.42, 0.54, height ) );
    color = mix( color, uTop, smoothstep( 0.5, 0.84, height ) );

    // 太阳：一个小日轮 + 一圈大范围暖光
    float sunDot = max( dot( dir, normalize( uSunDir ) ), 0.0 );
    color += uSunGlow * pow( sunDot, 320.0 ) * 2.0;
    color += uSunGlow * pow( sunDot, 6.0 ) * 0.12;

    // 云带：只在中高空出现，浓度极低，避免变成一块块贴纸
    float band = sin( dir.x * 6.5 + dir.z * 4.2 ) * 0.5 + 0.5;
    band *= smoothstep( 0.54, 0.78, height ) * ( 1.0 - smoothstep( 0.9, 1.0, height ) );
    color = mix( color, uCloud, band * 0.1 );

    // 地平线以下压暗，让远处地面和天空的接缝柔和一点
    color *= mix( 0.78, 1.0, smoothstep( 0.3, 0.5, height ) );

    gl_FragColor = vec4( color, 1.0 );

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 环境贴图专用片元：保持线性、不做色调映射，PMREM 需要的是原始辐射度
const SKY_ENV_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSunGlow;
  uniform vec3 uCloud;
  uniform vec3 uSunDir;
  varying vec3 vDir;

  void main() {
    vec3 dir = normalize( vDir );
    float height = clamp( dir.y * 0.5 + 0.5, 0.0, 1.0 );

    vec3 color = mix( uHorizon, uMid, smoothstep( 0.42, 0.54, height ) );
    color = mix( color, uTop, smoothstep( 0.5, 0.84, height ) );

    float sunDot = max( dot( dir, normalize( uSunDir ) ), 0.0 );
    color += uSunGlow * pow( sunDot, 320.0 ) * 2.0;
    color += uSunGlow * pow( sunDot, 6.0 ) * 0.12;

    gl_FragColor = vec4( color, 1.0 );
  }
`;

function createSkyMaterial(sunDirection, fragmentShader) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(palette.skyTop) },
      uMid: { value: new THREE.Color(palette.skyMid) },
      uHorizon: { value: new THREE.Color(palette.skyHorizon) },
      uSunGlow: { value: new THREE.Color(palette.sunGlow) },
      uCloud: { value: new THREE.Color('#EBD8BC') },
      uSunDir: { value: sunDirection.clone().normalize() },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader,
  });
}

/**
 * 创建天空
 * @returns {{ mesh: THREE.Mesh, envMap: THREE.Texture|null, dispose: () => void }}
 */
export function createSky(renderer, sunDirection) {
  // 半径要大于相机远裁剪的常用范围，保证任何机位都包在天空里
  const geometry = new THREE.SphereGeometry(260, 32, 16);

  const mesh = new THREE.Mesh(geometry, createSkyMaterial(sunDirection, SKY_FRAGMENT));
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;

  // 用一份独立材质烘环境贴图，避免把色调映射曲线烘进反射
  let envMap = null;
  let pmrem = null;
  const envGeometry = new THREE.SphereGeometry(200, 24, 12);
  const envMaterial = createSkyMaterial(sunDirection, SKY_ENV_FRAGMENT);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(envGeometry, envMaterial));

  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(envScene, 0.02, 0.1, 400);
    envMap = target.texture;
  } catch (error) {
    console.warn('[style/sky] 环境贴图生成失败，金属反射将退化为平色', error);
  } finally {
    envGeometry.dispose();
    envMaterial.dispose();
    pmrem?.dispose();
  }

  return {
    mesh,
    envMap,
    dispose() {
      geometry.dispose();
      mesh.material.dispose();
    },
  };
}
