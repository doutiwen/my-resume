// 气态巨行星：表面更平滑、大气更厚、可带环
// 知识点：降低 roughness 让高光更柔和，配合菲涅尔大气壳，才有「气体球」的柔润感
import { Planet } from './Planet.js';

export class GasGiant extends Planet {
  surfaceStyle() {
    return { roughness: 0.72, metalness: 0 };
  }

  categoryDefaults() {
    return {
      atmosphere: { scale: 1.06, color: this.data.themeColor, intensity: 0.36, power: 2.8 },
      clouds: null,
      ring: null,
    };
  }
}
