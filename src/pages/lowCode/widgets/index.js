// 内置组件来源：与远端组件走同一套 provider 协议
import { SDK_VERSION } from '../core/constants';
import pageManifest from './builtin/lc-page/manifest';
import boxManifest from './builtin/lc-box/manifest';
import textManifest from './builtin/lc-text/manifest';
import buttonManifest from './builtin/lc-button/manifest';
import imageManifest from './builtin/lc-image/manifest';
import dataViewManifest from './builtin/lc-data-view/manifest';
import chartManifest from './builtin/lc-chart/manifest';
import dataTableManifest from './builtin/lc-data-table/manifest';
import formManifest from './builtin/lc-form/manifest';
import formItemManifest from './builtin/lc-form-item/manifest';
import jsonViewManifest from './builtin/lc-json-view/manifest';
import tabsManifest from './builtin/lc-tabs/manifest';
import realtimeLineManifest from './builtin/lc-realtime-line/manifest';
import ifManifest from './builtin/lc-if/manifest';
import pagesManifest from './builtin/lc-pages/manifest';
import dialogManifest from './builtin/lc-dialog/manifest';

const builtinProvider = {
  id: 'builtin',
  sdkVersion: SDK_VERSION,
  mode: 'local',
  load: async () => [
    pageManifest,
    boxManifest,
    textManifest,
    buttonManifest,
    imageManifest,
    dataViewManifest,
    chartManifest,
    dataTableManifest,
    formManifest,
    formItemManifest,
    jsonViewManifest,
    tabsManifest,
    realtimeLineManifest,
    ifManifest,
    pagesManifest,
    dialogManifest,
  ],
};

// 幂等安装：HMR 重复执行时不会因重复注册报错
export function installBuiltinWidgets(reg) {
  if (!reg.providers.has(builtinProvider.id)) {
    reg.registerProvider(builtinProvider);
  }
  return reg;
}
