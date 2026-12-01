/**
 * 演示用底图配置
 * 真实项目里这里是 XYZ/WMTS 服务地址；这里用纯色 SVG 瓦片代替，
 * 目的是在不依赖外部服务的前提下验证「底图图层切换」这条链路
 */

/** 生成纯色瓦片 URL */
function solidTile(color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${color}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** 生成半透明的注记瓦片：带几条短线，用来验证注记层开关 */
function noteTile() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
    <g stroke="#64748b" stroke-width="2" stroke-linecap="round" opacity="0.75">
      <path d="M24 48h56"/><path d="M150 96h48"/><path d="M64 168h72"/><path d="M196 208h36"/>
    </g>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** 三套底图：浅色（带注记）、地形（带两个子项）、深色 */
export function createDemoBasemaps() {
  return [
    {
      id: 'light',
      label: '浅色',
      color: '#e8eef2',
      type: 'TileLayer',
      url: solidTile('#e8eef2'),
      children: [
        { id: 'light-note', label: '注记', type: 'TileLayer', url: noteTile(), isNote: true },
      ],
    },
    {
      id: 'terrain',
      label: '地形',
      color: '#dfe7dd',
      children: [
        { id: 'terrain-standard', label: '标准', type: 'TileLayer', url: solidTile('#dfe7dd') },
        { id: 'terrain-hd', label: '高清', type: 'TileLayer', url: solidTile('#c9dbc4') },
      ],
    },
    {
      id: 'dark',
      label: '深色',
      color: '#1f2937',
      type: 'TileLayer',
      url: solidTile('#1f2937'),
    },
  ];
}
