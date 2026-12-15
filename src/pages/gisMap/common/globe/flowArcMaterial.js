/**
 * 流向弧线的「流光」材质
 * 自定义 Cesium Material（GLSL）：整条线保留淡色底光，叠加一颗沿弧线方向移动的亮头与拖尾；
 * 弧线采样点从起点到终点排列、st.s 递增，因此流光方向天然是「起点 → 终点」
 */
export const FLOW_MATERIAL_TYPE = 'GisFlowArc';

export const FLOW_SHADER_SOURCE = `
uniform vec4 colorTail;
uniform vec4 colorHead;
uniform float speed;
uniform float repeat;
uniform float tailPower;
uniform float phase;

czm_material czm_getMaterial(czm_materialInput materialInput)
{
  czm_material material = czm_getDefaultMaterial(materialInput);
  vec2 st = materialInput.st;

  // 横向：中心亮、两侧渐隐，形成霓虹边缘但保证主体清晰
  float across = 1.0 - abs(st.t * 2.0 - 1.0);
  float core = smoothstep(0.35, 0.95, across);

  // 纵向：亮头沿 +s 方向移动，尾部拖淡；czm_frameNumber 由 Cesium 每帧自动递增
  float timeline = fract(st.s * repeat - czm_frameNumber * speed + phase);
  float pulse = pow(timeline, tailPower);

  // 整条线从起点到尾端做紫 → 霓虹粉的渐变，与绿色柱体形成强对比
  vec4 tint = mix(colorTail, colorHead, st.s);
  // 流光头部再向白热过渡，增强“炫光”感
  vec3 rgb = mix(tint.rgb, vec3(1.0), pulse * 0.9);

  float baseline = 0.22 * core;
  float alpha = clamp(baseline + pulse * core, 0.0, 1.0);

  material.diffuse = rgb;
  material.alpha = alpha;
  return material;
}
`;

/** 注册自定义材质（只需注册一次） */
export function ensureFlowArcMaterial(cesium) {
  if (cesium.Material._materialCache.getMaterial(FLOW_MATERIAL_TYPE)) return;
  cesium.Material._materialCache.addMaterial(FLOW_MATERIAL_TYPE, {
    fabric: {
      type: FLOW_MATERIAL_TYPE,
      uniforms: {
        colorTail: cesium.Color.fromCssColorString('#7c3aed'),
        colorHead: cesium.Color.fromCssColorString('#ff3ea5'),
        speed: 0.006,
        repeat: 1.0,
        tailPower: 3.0,
        phase: 0.0,
      },
      source: FLOW_SHADER_SOURCE,
    },
    translucent: true,
  });
}

/**
 * 创建流光材质属性
 * @param {object} cesium Cesium 命名空间
 * @param {{ colorTail?: string, colorHead?: string, speed?: number, repeat?: number, tailPower?: number, phase?: number }} [options]
 */
export function createFlowArcMaterialProperty(cesium, options = {}) {
  ensureFlowArcMaterial(cesium);
  const uniforms = {
    colorTail: cesium.Color.fromCssColorString(options.colorTail ?? '#7c3aed'),
    colorHead: cesium.Color.fromCssColorString(options.colorHead ?? '#ff3ea5'),
    speed: options.speed ?? 0.006,
    repeat: options.repeat ?? 1.0,
    tailPower: options.tailPower ?? 3.0,
    phase: options.phase ?? 0.0,
  };
  const definitionChanged = new cesium.Event();

  const property = {
    isConstant: false,
    definitionChanged,
    getType: () => FLOW_MATERIAL_TYPE,
    getValue: (time, result) => {
      const out = result ?? {};
      out.colorTail = uniforms.colorTail;
      out.colorHead = uniforms.colorHead;
      out.speed = uniforms.speed;
      out.repeat = uniforms.repeat;
      out.tailPower = uniforms.tailPower;
      out.phase = uniforms.phase;
      return out;
    },
    equals: (other) => other === property,
  };

  return property;
}
