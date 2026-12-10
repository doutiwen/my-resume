/**
 * 定义一个组件类型。
 * 组件只描述数据形状，不写行为；create 必须每次返回新对象。
 */
export function defineComponent(name, create) {
  return Object.freeze({ name, create });
}
