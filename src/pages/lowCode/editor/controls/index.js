// 控件注册：控件 key 与实现解耦，属性面板只认 key
import { CONTROL, controls } from '../../core/index.js';
import InputControl from './InputControl.vue';
import TextareaControl from './TextareaControl.vue';
import NumberControl from './NumberControl.vue';
import SwitchControl from './SwitchControl.vue';
import SelectControl from './SelectControl.vue';
import ColorControl from './ColorControl.vue';
import SizeControl from './SizeControl.vue';
import JsonControl from './JsonControl.vue';
import DataSourceControl from './DataSourceControl.vue';
import ColumnEditor from './ColumnEditor.vue';
import KeyValueEditor from './KeyValueEditor.vue';
import EventListControl from './EventListControl.vue';

const MAP = {
  [CONTROL.INPUT]: InputControl,
  [CONTROL.TEXTAREA]: TextareaControl,
  [CONTROL.NUMBER]: NumberControl,
  [CONTROL.SWITCH]: SwitchControl,
  [CONTROL.SELECT]: SelectControl,
  [CONTROL.COLOR]: ColorControl,
  [CONTROL.SIZE]: SizeControl,
  [CONTROL.JSON]: JsonControl,
  [CONTROL.DATA_SOURCE]: DataSourceControl,
  [CONTROL.COLUMNS]: ColumnEditor,
  [CONTROL.KEY_VALUE]: KeyValueEditor,
  [CONTROL.EVENT_LIST]: EventListControl,
};

// 幂等安装，HMR 重复执行不报错
export function installControls() {
  for (const key of Object.keys(MAP)) {
    if (!controls.has(key)) controls.register(key, MAP[key]);
  }
}
