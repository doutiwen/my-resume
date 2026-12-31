import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * 后期链路：场景 → 轻微泛光 → 输出
 *
 * 卡通风格里泛光是「脏」的主要来源，所以强度与半径都压得很低，
 * 只让灯笼、日轮这类真正过亮的东西溢一点点；色调映射与色彩空间统一交给 OutputPass。
 */
export function createPostChain(renderer, scene, camera, size) {
  try {
    const composer = new EffectComposer(renderer);
    composer.setSize(size.width, size.height);
    composer.addPass(new RenderPass(scene, camera));

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      0.18, // 强度：只加一层薄光
      0.55, // 半径
      0.95, // 阈值：只有日轮与灯笼会过线
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    return { composer, bloom };
  } catch (error) {
    // 后期不可用时退回直出，画面信息不受影响
    console.warn('[style/post] 后期链路初始化失败，改为直出', error);
    return null;
  }
}
