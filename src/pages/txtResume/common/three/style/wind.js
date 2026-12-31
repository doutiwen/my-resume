import * as THREE from 'three';

/**
 * 全局风场（草木共用）
 *
 * 思路：所有摆动对象读同一组 uniform（风向 / 时间 / 强度），
 * 阵风由「沿风向传播的行波」计算，所以整片草地会被同一阵风依次推倒，
 * 而不是每株草各摆各的。
 *
 * 注入方式：往顶点着色器 begin_vertex 之后追加偏移代码，
 * 依赖 instanceMatrix（实例化植被）与 position.y（离根部的相对高度）。
 */

export const windUniforms = {
  time: { value: 0 },
  // 风向（XZ 平面）：往 +x +z 方向吹，和黄昏主光的侧向一致
  direction: { value: new THREE.Vector2(0.86, 0.51).normalize() },
  strength: { value: 1 },
};

export function tickWind(elapsed) {
  windUniforms.time.value = elapsed;
}

export function setWindStrength(strength) {
  windUniforms.strength.value = strength;
}

/**
 * JS 版阵风采样（与着色器里的 windGustAt 同公式）
 * 飘叶等 CPU 驱动的效果用它判断「阵风到没到」，保证和草木摆动同节奏
 */
export function sampleWindGust(x, z, speed = 1) {
  const dir = windUniforms.direction.value;
  const time = windUniforms.time.value;
  const travel = x * dir.x + z * dir.y;
  const wave = Math.sin(travel * 0.17 - time * 1.15 * speed);
  const detail = Math.sin(travel * 0.45 - time * 2.4 * speed + x * 0.13);
  return Math.max(0, Math.min(1.4, 0.65 + 0.35 * wave + 0.12 * detail));
}

// 公共声明：阵风行波函数
const WIND_PARS = `
uniform float uWindTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uWindBase;
uniform float uWindSpan;
uniform float uWindAmplitude;
uniform float uWindSpeed;

float windGustAt( vec2 worldXZ, float speed ) {
  float travel = dot( worldXZ, uWindDir );
  float wave = sin( travel * 0.17 - uWindTime * 1.15 * speed );
  float detail = sin( travel * 0.45 - uWindTime * 2.4 * speed + worldXZ.x * 0.13 );
  return clamp( 0.65 + 0.35 * wave + 0.12 * detail, 0.0, 1.4 );
}
`;

/**
 * 把风摆注入到材质
 * @param {object} shader onBeforeCompile 的 shader 对象
 * @param {{ base: number, span: number, amplitude: number, speed?: number }} options
 *   base：几何体最低点的 y；span：几何体高度；amplitude：顶部最大偏移（本地单位）；speed：摆动快慢
 */
export function injectWind(shader, { base, span, amplitude, speed = 1 }) {
  shader.uniforms.uWindTime = windUniforms.time;
  shader.uniforms.uWindDir = windUniforms.direction;
  shader.uniforms.uWindStrength = windUniforms.strength;
  shader.uniforms.uWindBase = { value: base };
  shader.uniforms.uWindSpan = { value: span };
  shader.uniforms.uWindAmplitude = { value: amplitude };
  shader.uniforms.uWindSpeed = { value: speed };

  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${WIND_PARS}`)
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        #ifdef USE_INSTANCING
          vec3 windOrigin = instanceMatrix[3].xyz;
        #else
          vec3 windOrigin = modelMatrix[3].xyz;
        #endif

        // 世界风向转到实例本地空间：实例只有绕 Y 的旋转，取矩阵列向量投影即可
        vec3 windWorld = vec3( uWindDir.x, 0.0, uWindDir.y );
        #ifdef USE_INSTANCING
          mat3 windBasis = mat3( instanceMatrix );
          vec3 windLocal = normalize( vec3(
            dot( windBasis[0], windWorld ), 0.0, dot( windBasis[2], windWorld )
          ) + vec3( 1e-5 ) );
        #else
          vec3 windLocal = normalize( windWorld );
        #endif

        // 根部不动、顶部摆幅最大：用高度的平方做弯曲权重
        float windH = clamp( ( position.y - uWindBase ) / uWindSpan, 0.0, 1.0 );
        float windBend = windH * windH;
        float windGust = windGustAt( windOrigin.xz, uWindSpeed );
        float windAmount = uWindAmplitude * uWindStrength * windBend * windGust;

        transformed += windLocal * windAmount;

        // 侧向轻颤：让叶片/树冠不是整体平移
        float windFlutter = sin( uWindTime * uWindSpeed * 2.6 + windOrigin.x * 1.9 + position.y * 2.4 );
        transformed += vec3( -windLocal.z, 0.0, windLocal.x ) * windFlutter * windAmount * 0.3;
      }
      `,
    );
}
