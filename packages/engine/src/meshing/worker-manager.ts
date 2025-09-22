export type MicroNeighborPlanes = {
  nx: Uint16Array; px: Uint16Array; ny: Uint16Array; py: Uint16Array; nz: Uint16Array; pz: Uint16Array;
};

export type MicroJob = {
  block: [number, number, number];
  materials: Uint16Array;
  neighbors: MicroNeighborPlanes;
};

export type CoarseJob = {
  type: "coarse";
  block: [number, number, number];
  coarse: { size: number; kinds: Uint8Array; materials: Uint16Array };
};

export type MicroResult = {
  block: [number, number, number];
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array | Uint32Array;
};

export class MicroWorkerManager {
  private worker: Worker | null = null;
  private useWorker = false;
  private queue: Array<MicroJob | CoarseJob> = [];
  private scheduled = false;
  private busy = false;
  private onResults: (results: MicroResult[]) => void;
  private onUploadMeasured?: (uploadMs: number) => void;
  private messageHandler?: (e: MessageEvent) => void;
  private optimize: boolean = false;

  constructor(params: {
    onResults: (results: MicroResult[]) => void;
    onUploadMeasured?: (ms: number) => void;
  }) {
    this.onResults = params.onResults;
    this.onUploadMeasured = params.onUploadMeasured;
  }

  setup(customWorker: Worker | null, options?: { optimize?: boolean }) {
    try {
      this.worker = customWorker ?? new Worker(new URL("../workers/micro-mesh.worker.ts", import.meta.url), { type: "module" });
    } catch {
      this.worker = customWorker ?? null;
    }
    if (!this.worker) return;
    this.optimize = !!options?.optimize;
    const onMessage = (e: MessageEvent) => {
      const data = e.data as any;
      if (!data || data.type !== "meshBatchResult") return;
      this.busy = false;
      const tStartUpload = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      try {
        this.onResults(data.results as MicroResult[]);
      } finally {
        const tEndUpload = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        this.onUploadMeasured?.(tEndUpload - tStartUpload);
      }
      if (this.queue.length) {
        this.flush();
      }
    };
    this.messageHandler = onMessage;
    this.worker.addEventListener("message", onMessage as EventListener);
  }

  enable() {
    this.useWorker = !!this.worker;
  }

  disable() {
    this.useWorker = false;
  }

  isEnabled(): boolean {
    return this.useWorker && !!this.worker;
  }

  isBusy(): boolean { return this.busy; }
  getQueueLength(): number { return this.queue.length; }

  enqueue(job: MicroJob | CoarseJob) {
    if (!this.isEnabled()) return;
    this.queue.push(job);
    if (!this.scheduled) {
      this.scheduled = true;
      Promise.resolve().then(() => {
        this.scheduled = false;
        this.flush();
      });
    }
  }

  flush() {
    if (!this.worker || this.busy || this.queue.length === 0) return;
    this.busy = true;
    const jobs = this.queue.splice(0, this.queue.length);
    const transferables: Array<Transferable> = [];
    const payloadJobs = jobs.map(j => {
      if ((j as any).type === "coarse") {
        const c = j as CoarseJob;
        transferables.push(c.coarse.kinds.buffer as ArrayBuffer, c.coarse.materials.buffer as ArrayBuffer);
        return c;
      } else {
        const m = (j as MicroJob);
        transferables.push(
          m.materials.buffer as ArrayBuffer,
          m.neighbors.nx.buffer as ArrayBuffer,
          m.neighbors.px.buffer as ArrayBuffer,
          m.neighbors.ny.buffer as ArrayBuffer,
          m.neighbors.py.buffer as ArrayBuffer,
          m.neighbors.nz.buffer as ArrayBuffer,
          m.neighbors.pz.buffer as ArrayBuffer,
        );
        return { block: m.block, materials: m.materials, neighbors: m.neighbors };
      }
    });
    this.worker.postMessage({ type: "meshBatch", jobs: payloadJobs, options: { optimize: this.optimize } }, transferables);
  }

  async awaitIdle(pollMs = 10): Promise<void> {
    while (this.busy || this.queue.length > 0) {
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }

  dispose() {
    if (this.worker && this.messageHandler) {
      try { this.worker.removeEventListener("message", this.messageHandler as EventListener); } catch {}
    }
    if (this.worker && typeof (this.worker as any).terminate === "function") {
      try { (this.worker as any).terminate(); } catch {}
    }
    this.worker = null;
    this.queue = [];
    this.busy = false;
    this.scheduled = false;
    this.useWorker = false;
  }
}


