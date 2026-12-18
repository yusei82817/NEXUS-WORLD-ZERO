import { WORLD_CONFIG, chunkKey, getChunkCoord } from '../core/world-config.js';

/**
 * Deterministic circular chunk window with bounded asynchronous generation.
 * buildChunk({x,z,lod,signal}) must return a disposable THREE.Object3D or null.
 */
export class ChunkStreamer {
  constructor({ scene, buildChunk, chunkSize = WORLD_CONFIG.chunkSize, radius = WORLD_CONFIG.renderRadius, concurrency = 2 }) {
    this.scene = scene;
    this.buildChunk = buildChunk;
    this.chunkSize = chunkSize;
    this.radius = radius;
    this.concurrency = Math.max(1, concurrency);
    this.loaded = new Map();
    this.pending = new Map();
    this.queue = [];
    this.activeJobs = 0;
    this.disposed = false;
  }

  update(worldX, worldZ) {
    if (this.disposed) return;
    const centerX = getChunkCoord(worldX, this.chunkSize);
    const centerZ = getChunkCoord(worldZ, this.chunkSize);
    const desired = new Map();

    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared > this.radius * this.radius) continue;
        const x = centerX + dx, z = centerZ + dz;
        const key = chunkKey(x, z);
        const distance = Math.sqrt(distanceSquared);
        const lod = distance <= 2 ? 0 : distance <= 5 ? 1 : distance <= 8 ? 2 : 3;
        desired.set(key, { x, z, lod, distanceSquared });
      }
    }

    for (const [key, chunk] of this.loaded) {
      if (!desired.has(key)) {
        this.scene.remove(chunk.object);
        chunk.object.traverse?.(node => {
          if (!node.isMesh) return;
          node.geometry?.dispose?.();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          for (const material of materials) material?.dispose?.();
        });
        this.loaded.delete(key);
      }
    }

    for (const [key, spec] of desired) {
      if (this.loaded.has(key) || this.pending.has(key)) continue;
      this.queue.push({ key, ...spec });
    }
    this.queue.sort((a, b) => a.distanceSquared - b.distanceSquared);
    this.pump();
  }

  pump() {
    while (!this.disposed && this.activeJobs < this.concurrency && this.queue.length) {
      const job = this.queue.shift();
      if (this.loaded.has(job.key) || this.pending.has(job.key)) continue;
      const controller = new AbortController();
      this.pending.set(job.key, controller);
      this.activeJobs++;
      Promise.resolve(this.buildChunk({ x: job.x, z: job.z, lod: job.lod, signal: controller.signal }))
        .then(object => {
          if (!object) return;
          if (this.disposed || controller.signal.aborted || !this.pending.has(job.key)) {
            object.traverse?.(node => {
              if (!node.isMesh) return;
              node.geometry?.dispose?.();
              const materials = Array.isArray(node.material) ? node.material : [node.material];
              for (const material of materials) material?.dispose?.();
            });
            return;
          }
          this.loaded.set(job.key, { object, lod: job.lod });
          this.scene.add(object);
        })
        .catch(error => {
          if (error?.name !== 'AbortError') console.error(`Chunk generation failed (${job.key}):`, error);
        })
        .finally(() => {
          this.pending.delete(job.key);
          this.activeJobs--;
          this.pump();
        });
    }
  }

  dispose() {
    this.disposed = true;
    this.queue.length = 0;
    for (const controller of this.pending.values()) controller.abort();
    this.pending.clear();
    for (const { object } of this.loaded.values()) {
      this.scene.remove(object);
      object.traverse?.(node => {
        if (!node.isMesh) return;
        node.geometry?.dispose?.();
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) material?.dispose?.();
      });
    }
    this.loaded.clear();
  }
}
