// 表单与表单项之间的注入契约：子项注册自己，父级负责收集与校验
export const FORM_CTX = Symbol.for('lc.form');
