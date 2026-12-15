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

/** 三套底图：浅色（离线，带注记）、地形（在线）、卫星影像（在线） */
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
      id: 'street',
      label: '街道图',
      color: '#e8eef2',
      type: 'TileLayer',
      // Esri 街道图：道路、铁路、城市与地名标注（Web Mercator，4326 下自动重投影）
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      projection: 'EPSG:3857',
      crossOrigin: 'anonymous',
      thumbnail:
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/2/1/3',
    },
    {
      id: 'terrain',
      label: '地形',
      color: '#dfe7dd',
      // 真实地形底图：晕渲地貌与地形图（Web Mercator，4326 视图下自动重投影）
      children: [
        {
          id: 'terrain-relief',
          label: '晕渲',
          type: 'TileLayer',
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
          projection: 'EPSG:3857',
          crossOrigin: 'anonymous',
        },
        {
          id: 'terrain-topo',
          label: '地形图',
          type: 'TileLayer',
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
          projection: 'EPSG:3857',
          crossOrigin: 'anonymous',
        },
      ],
      thumbnail:
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/2/1/3',
    },
    {
      id: 'satellite',
      label: '卫星影像',
      color: '#274b3a',
      type: 'TileLayer',
      // Esri World Imagery：Web Mercator 瓦片；4326 视图下由 OL 自动重投影
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      projection: 'EPSG:3857',
      // 影像服务支持 CORS，出图合成不会污染画布
      crossOrigin: 'anonymous',
      thumbnail:
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/2/1/3',
    },
  ];
}
