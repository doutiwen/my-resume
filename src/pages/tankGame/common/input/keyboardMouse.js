const PREVENT_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * 键盘 + 鼠标输入适配器。
 * 只采集原始状态，不解释移动方向；方向换算由 inputSystem + GameRenderer 完成。
 */
export class KeyboardMouseInput {
  constructor(container) {
    this.container = container;
    this.canvas = null;
    this.keys = new Set();
    this.pointerDown = false;
    this.ndcX = 0;
    this.ndcY = 0;
    this.handlers = null;
  }

  attach(canvas) {
    this.canvas = canvas;

    const keyDown = (event) => {
      if (PREVENT_KEYS.has(event.code)) event.preventDefault();
      this.keys.add(event.code);
    };
    const keyUp = (event) => {
      this.keys.delete(event.code);
    };
    const blur = () => this.reset();
    const pointerMove = (event) => {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    };
    const pointerDown = (event) => {
      if (event.button !== 0) return;
      this.pointerDown = true;
      this.canvas.setPointerCapture?.(event.pointerId);
    };
    const pointerUp = (event) => {
      if (event.button !== 0) return;
      this.pointerDown = false;
      if (this.canvas.hasPointerCapture?.(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
    };
    const contextMenu = (event) => event.preventDefault();

    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    window.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointercancel', pointerUp);
    canvas.addEventListener('contextmenu', contextMenu);

    this.handlers = {
      keyDown,
      keyUp,
      blur,
      pointerMove,
      pointerDown,
      pointerUp,
      contextMenu,
    };
  }

  getState() {
    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const right =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    return {
      forward,
      right,
      fire: this.pointerDown,
      ndcX: this.ndcX,
      ndcY: this.ndcY,
    };
  }

  reset() {
    this.keys.clear();
    this.pointerDown = false;
  }

  dispose() {
    if (!this.handlers) return;

    const canvas = this.canvas;
    window.removeEventListener('keydown', this.handlers.keyDown);
    window.removeEventListener('keyup', this.handlers.keyUp);
    window.removeEventListener('blur', this.handlers.blur);
    window.removeEventListener('pointerup', this.handlers.pointerUp);
    canvas?.removeEventListener('pointermove', this.handlers.pointerMove);
    canvas?.removeEventListener('pointerdown', this.handlers.pointerDown);
    canvas?.removeEventListener('pointercancel', this.handlers.pointerUp);
    canvas?.removeEventListener('contextmenu', this.handlers.contextMenu);

    this.handlers = null;
    this.canvas = null;
    this.reset();
  }
}
