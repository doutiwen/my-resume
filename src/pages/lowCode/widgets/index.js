// 内置组件来源：与远端组件走同一套 provider 协议
import { SDK_VERSION } from '../core/constants';
import pageManifest from './builtin/lc-page/manifest';
import boxManifest from './builtin/lc-box/manifest';
import textManifest from './builtin/lc-text/manifest';
import buttonManifest from './builtin/lc-button/manifest';
import dataViewManifest from './builtin/lc-data-view/manifest';

export const builtinProvider = {
  id: 'builtin',
  sdkVersion: SDK_VERSION,
  mode: 'local',
  load: async () => [
    pageManifest,
    boxManifest,
    textManifest,
    buttonManifest,
    dataViewManifest,
  ],
};

// 幂等安装：HMR 重复执行时不会因重复注册报错
export function installBuiltinWidgets(reg) {
  if (!reg.providers.has(builtinProvider.id)) {
    reg.registerProvider(builtinProvider);
  }
  return reg;
}
