// 冰巨星：甲烷雾霾导致边缘辉光更明显，轴倾角大（天王星几乎躺倒）
// 知识点：轴倾角由 tiltGroup.rotation.z 控制，97.77° 会让自转轴几乎躺在黄道面上
import { Planet } from './Planet.js';

export class IceGiant extends Planet {
  surfaceStyle() {
    return { roughness: 0.55, metalness: 0 };
  }

  categoryDefaults() {
    return {
      // 甲烷雾霾更明显，但半径别拉太大，否则看起来像个空心圆环
      atmosphere: { scale: 1.07, color: this.data.themeColor, intensity: 0.5, power: 2.6 },
      clouds: null,
      ring: null,
    };
  }
}
