/**
 * 坦克模型注册表。
 * 现在不加载任何 GLB，全部走程序化 fallback；
 * 后续只要在 tankModelDefinitions.js 里填 url，渲染层会自动使用 GLB。
 */
export class TankModelRegistry {
  constructor(definitions = {}) {
    this.definitions = new Map(Object.entries(definitions));
    this.templates = new Map();
  }

  getDefinition(modelId) {
    return this.definitions.get(modelId) ?? null;
  }

  hasTemplate(modelId) {
    return this.templates.has(modelId);
  }

  async preload(modelIds = [...this.definitions.keys()]) {
    await Promise.all(modelIds.map((modelId) => this.load(modelId)));
  }

  async load(modelId) {
    const definition = this.getDefinition(modelId);
    if (!definition?.url || this.templates.has(modelId)) return null;

    try {
      // 动态导入：没有 GLB 时不会把 GLTFLoader 打进当前页面 chunk
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().loadAsync(definition.url);
      this.templates.set(modelId, {
        template: gltf.scene,
        definition,
      });
      return gltf.scene;
    } catch (error) {
      console.warn(`[TankModelRegistry] GLB 加载失败，回退程序化模型: ${modelId}`, error);
      return null;
    }
  }

  create(modelId, { color } = {}) {
    const entry = this.templates.get(modelId);
    if (!entry) return null;
    return this.createFromTemplate(entry, color);
  }

  createFromTemplate({ template, definition }, color) {
    const group = template.clone(true);
    group.scale.setScalar(definition.scale ?? 1);
    group.rotation.y = definition.rotationY ?? 0;

    group.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;

      // 可选：如果 GLB 里用 accent 材质做阵营装饰，可以在这里按 color 覆盖
      if (color && object.userData?.teamColor) {
        object.material = object.material.clone();
        object.material.color?.set(color);
      }
    });

    return {
      group,
      turret: definition.nodes?.turret
        ? group.getObjectByName(definition.nodes.turret)
        : null,
      barrel: definition.nodes?.barrel
        ? group.getObjectByName(definition.nodes.barrel)
        : null,
      debugRing: null,
      source: 'glb',
    };
  }

  dispose() {
    const geometries = new Set();
    const materials = new Set();

    for (const { template } of this.templates.values()) {
      template.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (Array.isArray(object.material)) {
          object.material.forEach((material) => materials.add(material));
        } else if (object.material) {
          materials.add(object.material);
        }
      });
    }

    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.templates.clear();
  }

  getDebugState() {
    return {
      loaded: [...this.templates.keys()],
      configured: [...this.definitions.values()]
        .filter((definition) => Boolean(definition.url))
        .map((definition) => definition.id),
    };
  }
}
