// 岩石行星：表面粗糙、几乎无大气、没有环
// 知识点：MeshStandardNodeMaterial 的 roughness 越接近 1 越哑光，岩石/尘埃表面就该这么设
import { Planet } from './Planet.js';

export class TerrestrialPlanet extends Planet {
  surfaceStyle() {
    return { roughness: 0.95, metalness: 0.02 };
  }

  categoryDefaults() {
    return {
      // 薄大气：只在边缘留一层淡淡的辉光
      atmosphere: { scale: 1.04, color: this.data.themeColor, intensity: 0.18, power: 3.4 },
      clouds: null,
      ring: null,
    };
  }
}
