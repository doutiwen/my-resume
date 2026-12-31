import * as THREE from 'three';
import { wrapText } from './wrapText';

/**
 * SDF 文字（管线 A）
 *
 * 用自建的字形图集逐字生成四边形，片元里用距离值做抗锯齿与描边。
 * 优点：字形边缘按屏幕像素计算，任意距离推近都清晰；
 * 代价：每个字一个四边形，字数多时要靠字符数上限和 LOD 控制。
 */

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform vec3 uOutlineColor;
  uniform float uOutlineWidth;
  varying vec2 vUv;

  #include <common>

  void main() {
    float distanceValue = texture2D( uMap, vUv ).r;
    // 用屏幕空间导数决定过渡宽度：远看自动变软，近看保持锐利
    float feather = max( fwidth( distanceValue ) * 0.9, 0.004 );

    float fill = smoothstep( 0.5 - feather, 0.5 + feather, distanceValue );
    float outline = smoothstep(
      0.5 - uOutlineWidth - feather,
      0.5 - uOutlineWidth + feather,
      distanceValue
    );

    float alpha = max( fill, outline * 0.92 );
    if ( alpha < 0.01 ) discard;

    vec3 color = mix( uOutlineColor, uColor, fill );
    gl_FragColor = vec4( color, alpha );

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * 创建一块 SDF 文字
 * @param {object} options
 * @param {string} options.text 文本，支持 \n 强制换行
 * @param {object} options.atlas createGlyphAtlas 的返回值
 * @param {number} options.fontSizeWorld 字号（世界单位）
 * @param {number} options.maxWidth 行宽（世界单位）
 * @param {number} [options.lineHeight] 行高倍数
 * @param {string} [options.color] 填充色
 * @param {string} [options.outlineColor] 描边色
 * @param {number} [options.outlineWidth] 描边宽度（SDF 归一化单位，0.05 左右很细）
 * @param {'left'|'center'} [options.align]
 * @returns {THREE.Mesh}
 */
export function createSdfText(options) {
  const {
    text,
    atlas,
    lines: presetLines,
    fontSizeWorld = 0.08,
    maxWidth = 1,
    lineHeight = 1.55,
    color = '#F7EBD6',
    outlineColor = '#140F0A',
    outlineWidth = 0.09,
    align = 'center',
  } = options;

  const scale = fontSizeWorld / atlas.fontSize;
  const measure = (str) => atlas.measure(str, fontSizeWorld);
  // 已经算好的断行可以直接传入：两条管线共用同一份断行结果，差异只剩渲染方式
  const lines = presetLines ?? wrapText(text, maxWidth, measure);

  const positions = [];
  const uvs = [];
  const indices = [];
  const lineStep = lineHeight * fontSizeWorld;
  const blockHeight = lineStep * lines.length;
  let vertexCount = 0;

  lines.forEach((line, lineIndex) => {
    const lineWidth = measure(line);
    let pen = align === 'center' ? -lineWidth / 2 : 0;
    // 行基线：整块文字在竖直方向大致居中
    const baseline = blockHeight / 2 - lineStep * (lineIndex + 0.72);

    Array.from(line).forEach((char) => {
      const glyph = atlas.glyphs.get(char);

      if (glyph && glyph.inkWidth > 0) {
        const x0 = pen + glyph.offsetX * scale;
        const x1 = x0 + glyph.inkWidth * scale;
        const y0 = baseline + glyph.ascent * scale;
        const y1 = baseline - glyph.descent * scale;

        positions.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0);
        uvs.push(glyph.u0, glyph.v0, glyph.u1, glyph.v0, glyph.u1, glyph.v1, glyph.u0, glyph.v1);
        // 顶点顺序是「左上 → 右上 → 右下 → 左下」，按这个方向反过来绕，正面才朝向 +z
        indices.push(
          vertexCount,
          vertexCount + 2,
          vertexCount + 1,
          vertexCount,
          vertexCount + 3,
          vertexCount + 2,
        );
        vertexCount += 4;
      }

      pen += (glyph?.advance ?? atlas.fontSize * 0.5) * scale;
    });
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMap: { value: atlas.texture },
      uColor: { value: new THREE.Color(color) },
      uOutlineColor: { value: new THREE.Color(outlineColor) },
      uOutlineWidth: { value: outlineWidth },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
