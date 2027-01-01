import { ref } from 'vue';
import { STOP_KIND } from '../contracts/interactionActions';

/**
 * 一键漫游状态机
 *
 * 按导航站点顺序依次聚焦，等待镜头补间结束再按站点类型停留；
 * 手动切站、回总览、打印或再次点击按钮时调用 stop() 立即中止。
 *
 * @param {object} options
 * @param {() => object | null} options.getScene 获取当前 3D 场景实例
 * @param {Array<{ id: string, kind: string, type?: string }>} options.stops 导航站点列表
 * @param {(id: string) => void} options.focusStop 执行单站聚焦（不负责中止漫游）
 */
export function useResumeTour({ getScene, stops, focusStop }) {
  const active = ref(false);
  const index = ref(0);
  let token = 0;

  const dwellFor = (stop) => {
    if (stop.kind === STOP_KIND.station) {
      if (stop.type === 'project') return 4800;
      if (stop.type === 'work') return 4200;
      return 3200;
    }
    if (stop.kind === STOP_KIND.capability) return 4500;
    if (stop.kind === STOP_KIND.skills) return 3800;
    if (stop.kind === STOP_KIND.entry) return 3400;
    return 3000;
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // 等待镜头补间完成（带超时兜底，避免异常情况下卡死漫游）
  const waitForCamera = (currentToken) =>
    new Promise((resolve) => {
      let elapsed = 0;
      let last = performance.now();
      const check = () => {
        if (currentToken !== token || !active.value) {
          resolve(false);
          return;
        }
        const scene = getScene();
        if (!scene || !scene.isCameraMoving()) {
          resolve(true);
          return;
        }
        const now = performance.now();
        elapsed += now - last;
        last = now;
        if (elapsed > 7000) {
          resolve(true);
          return;
        }
        requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });

  const stop = () => {
    token += 1;
    active.value = false;
    index.value = 0;
  };

  const run = async () => {
    if (!getScene() || !stops.length) return;
    token += 1;
    const currentToken = token;
    active.value = true;

    for (let i = 0; i < stops.length; i += 1) {
      if (currentToken !== token || !active.value) return;
      const stop = stops[i];
      index.value = i;
      focusStop(stop.id);
      const settled = await waitForCamera(currentToken);
      if (!settled) return;
      await wait(dwellFor(stop));
      if (currentToken !== token || !active.value) return;
    }

    if (currentToken === token) {
      active.value = false;
      index.value = 0;
    }
  };

  const toggle = () => {
    if (active.value) stop();
    else run();
  };

  return { active, index, toggle, stop };
}
