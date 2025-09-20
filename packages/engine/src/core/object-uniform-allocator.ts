// Simple ring allocator for per-object uniforms backed by one big GPUBuffer.
// Uses fixed stride (bytesAlignedPerObject), which must satisfy device minUniformBufferOffsetAlignment.

export class ObjectUniformAllocator {
  private device: GPUDevice;
  private capacityObjects: number;
  private bytesPerObject: number;
  private floatsPerObject: number;
  private buffer: GPUBuffer;
  private cpuBacking: Float32Array;
  private nextSlot = 0;

  constructor(device: GPUDevice, capacityObjects: number, bytesAlignedPerObject: number) {
    this.device = device;
    this.capacityObjects = capacityObjects;
    this.bytesPerObject = bytesAlignedPerObject;
    this.floatsPerObject = bytesAlignedPerObject / 4;
    this.buffer = this.device.createBuffer({ size: capacityObjects * bytesAlignedPerObject, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.cpuBacking = new Float32Array(capacityObjects * this.floatsPerObject);
  }

  getBuffer(): GPUBuffer { return this.buffer; }
  getStrideBytes(): number { return this.bytesPerObject; }
  getStrideFloats(): number { return this.floatsPerObject; }
  getCpuBacking(): Float32Array { return this.cpuBacking; }

  allocateSlot(): number {
    const slot = this.nextSlot;
    this.nextSlot = Math.min(this.capacityObjects, this.nextSlot + 1);
    return slot;
  }

  getOffsetBytes(slot: number): number { return slot * this.bytesPerObject; }
  getOffsetFloats(slot: number): number { return slot * this.floatsPerObject; }

  flush(queue: GPUQueue, upToSlots?: number) {
    const writeSlots = upToSlots ?? this.nextSlot;
    if (writeSlots <= 0) return;
    const byteLength = writeSlots * this.bytesPerObject;
    queue.writeBuffer(this.buffer, 0, this.cpuBacking.buffer, 0, byteLength);
  }

  dispose() {
    try { this.buffer.destroy(); } catch {}
  }
}


