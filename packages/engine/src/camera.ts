import { mat4, vec3 } from "gl-matrix";

export class PerspectiveCamera {
  // Backing fields
  private _position: vec3 = vec3.fromValues(4, 3, 6);
  private _target: vec3 = vec3.fromValues(0, 0, 0);
  private _up: vec3 = vec3.fromValues(0, 1, 0);
  private _fov = (60 * Math.PI) / 180;
  private _aspect = 1;
  private _near = 0.1;
  private _far = 100;

  // Cached matrices
  private _view: mat4 = mat4.create();
  private _proj: mat4 = mat4.create();
  private _vp: mat4 = mat4.create();
  private _viewDirty = true;
  private _projDirty = true;

  // Properties with invalidation
  get position(): vec3 { return this._position; }
  set position(v: vec3) { this._position = v; this._viewDirty = true; }

  get target(): vec3 { return this._target; }
  set target(v: vec3) { this._target = v; this._viewDirty = true; }

  get up(): vec3 { return this._up; }
  set up(v: vec3) { this._up = v; this._viewDirty = true; }

  get fov(): number { return this._fov; }
  set fov(v: number) {
    const min = (5 * Math.PI) / 180;
    const max = (175 * Math.PI) / 180;
    this._fov = isFinite(v) ? Math.min(max, Math.max(min, v)) : this._fov;
    this._projDirty = true;
  }

  get aspect(): number { return this._aspect; }
  set aspect(v: number) {
    const safe = isFinite(v) && v > 0 ? v : 1;
    if (safe !== this._aspect) {
      this._aspect = safe;
      this._projDirty = true;
    }
  }

  get near(): number { return this._near; }
  set near(v: number) {
    const min = 1e-4;
    const nv = isFinite(v) && v > min ? v : min;
    if (nv !== this._near) {
      this._near = nv;
      this._projDirty = true;
    }
  }

  get far(): number { return this._far; }
  set far(v: number) {
    const fv = v === Infinity ? Infinity : (isFinite(v) ? Math.max(v, this._near + 1e-4) : this._far);
    if (fv !== this._far) {
      this._far = fv;
      this._projDirty = true;
    }
  }

  // Convenience
  lookAt(position: vec3, target: vec3, up: vec3 = this._up) {
    this._position = position; this._target = target; this._up = up;
    this._viewDirty = true;
  }

  updateAspectFromSize(width: number, height: number) {
    if (height <= 0) return;
    this.aspect = width / height;
  }

  // Matrices
  get viewMatrix(): mat4 {
    if (this._viewDirty) {
      mat4.lookAt(this._view, this._position, this._target, this._up);
      this._viewDirty = false;
    }
    return this._view;
  }

  get projectionMatrix(): mat4 {
    if (this._projDirty) {
      this.buildProjection(this._proj);
      this._projDirty = false;
    }
    return this._proj;
  }

  get viewProjectionMatrix(): mat4 {
    const v = this.viewMatrix; // ensures view up to date
    const p = this.projectionMatrix; // ensures proj up to date
    mat4.multiply(this._vp, p, v);
    return this._vp;
  }

  private buildProjection(out: mat4) {
    const fovy = this._fov;
    const aspect = this._aspect > 0 ? this._aspect : 1;
    const near = this._near;
    const far = this._far;
    const perspectiveZO = (mat4 as unknown as { perspectiveZO?: (out: mat4, fovy: number, aspect: number, near: number, far: number) => mat4 }).perspectiveZO;
    if (typeof perspectiveZO === "function" && isFinite(far)) {
      perspectiveZO(out, fovy, aspect, near, far);
      return;
    }
    // Manual fallback for ZO depth range (WebGPU/Vulkan/D3D). Right-handed.
    const f = 1.0 / Math.tan(fovy / 2);
    // Zero out then fill
    out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[12] = 0; out[13] = 0; out[15] = 0;
    if (!isFinite(far)) {
      // Infinite far plane: z_ndc = 1 + near / z (z < 0)
      out[10] = -1; // as far -> ∞, far/(near - far) -> -1
      out[11] = -1;
      out[14] = -near;
    } else {
      // Finite far plane
      const denom = near - far; // negative
      // Matches gl-matrix mat4.perspectiveZO (column-major)
      out[10] = far / denom;
      out[11] = -1;
      out[14] = (far * near) / denom;
    }
  }
}
