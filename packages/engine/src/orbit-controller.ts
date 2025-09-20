import { vec3 } from "gl-matrix";
import { PerspectiveCamera } from "./camera";

export interface OrbitControllerOptions {
  minDistance?: number;
  maxDistance?: number;
  minPolarAngle?: number; // radians, default ~ -89.5 deg
  maxPolarAngle?: number; // radians, default ~ +89.5 deg
  rotateSpeed?: number;   // radians per normalized drag unit
  panSpeed?: number;      // world units per normalized drag unit (scaled by distance and fov internally)
  zoomScale?: number;     // base multiplicative factor; applied as pow(zoomScale, |deltaY|/100)
  zoomToCursor?: boolean; // when true, wheel zoom keeps cursor over same world point (plane at target)
}

type PointerMode = "none" | "orbit" | "pan";

export class OrbitController {
  private camera: PerspectiveCamera;
  private domElement: HTMLElement | null;
  private target: vec3 = vec3.fromValues(0, 0, 0);
  private yaw = 0;   // around Y, 0 at +Z
  private pitch = 0; // elevation, 0 on XZ plane
  private distance = 1;
  private opts: Required<OrbitControllerOptions>;
  private isPointerDown = false;
  private pointerMode: PointerMode = "none";
  private lastX = 0;
  private lastY = 0;

  constructor(camera: PerspectiveCamera, domElement: HTMLElement | null = null, options?: OrbitControllerOptions) {
    this.camera = camera;
    this.domElement = domElement ?? null;
    this.opts = {
      minDistance: options?.minDistance ?? 0.1,
      maxDistance: options?.maxDistance ?? 1000,
      minPolarAngle: options?.minPolarAngle ?? (-Math.PI / 2 + (Math.PI / 180) * 0.5),
      maxPolarAngle: options?.maxPolarAngle ?? (Math.PI / 2 - (Math.PI / 180) * 0.5),
      rotateSpeed: options?.rotateSpeed ?? 0.3,
      panSpeed: options?.panSpeed ?? 0.9,
      zoomScale: options?.zoomScale ?? 1.06,
      zoomToCursor: options?.zoomToCursor ?? true,
    };
    this.syncFromCamera();
    if (this.domElement) {
      this.attach(this.domElement);
    }
  }

  attach(element: HTMLElement) {
    if (this.domElement) {
      this.detach();
    }
    this.domElement = element;
    const onPointerDown = (e: PointerEvent) => {
      if (!this.domElement) return;
      (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
      this.isPointerDown = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      if (e.button === 0 && !e.shiftKey) this.pointerMode = "orbit";
      else this.pointerMode = "pan";
      e.preventDefault();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!this.isPointerDown) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      // Speed modifiers: Shift = slow, Alt = fast (for both orbit and pan)
      const slow = e.shiftKey ? 0.35 : 1.0;
      const fast = (e.altKey || e.metaKey || e.ctrlKey) ? 2.0 : 1.0;
      const scale = slow * fast;
      if (this.pointerMode === "orbit") {
        this.orbit(dx * scale, dy * scale);
      } else if (this.pointerMode === "pan") {
        this.panPixels(dx * scale, dy * scale);
      }
      e.preventDefault();
    };
    const onPointerUp = (e: PointerEvent) => {
      (e.target as HTMLElement)?.releasePointerCapture?.(e.pointerId);
      this.isPointerDown = false;
      this.pointerMode = "none";
      e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      // Continuous scaling based on wheel delta in pixels (deltaMode 0)
      // Typical mouse notch ~ 100; trackpads can be smaller/larger.
      const magnitude = Math.abs(e.deltaY) / 100; // normalize to ~1 per notch
      const base = this.opts.zoomScale;
      const factor = Math.pow(base, Math.min(10, magnitude));
      const scale = e.deltaY > 0 ? factor : 1 / factor;
      if (this.domElement && this.opts.zoomToCursor) {
        const rect = this.domElement.getBoundingClientRect();
        const offsetXpx = (e.clientX - rect.left) - rect.width / 2;
        const offsetYpx = (e.clientY - rect.top) - rect.height / 2;
        this.dollyAtPointer(scale, offsetXpx, offsetYpx, rect.width, rect.height);
      } else {
        this.dollyScale(scale);
      }
      e.preventDefault();
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    this.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    this.domElement.addEventListener("wheel", onWheel, { passive: false });
    this.domElement.addEventListener("contextmenu", onContextMenu);
    (this as any)._handlers = { onPointerDown, onPointerMove, onPointerUp, onWheel, onContextMenu };
  }

  detach() {
    if (!this.domElement) return;
    const h = (this as any)._handlers;
    if (h) {
      this.domElement.removeEventListener("pointerdown", h.onPointerDown);
      window.removeEventListener("pointermove", h.onPointerMove);
      window.removeEventListener("pointerup", h.onPointerUp);
      this.domElement.removeEventListener("wheel", h.onWheel);
      this.domElement.removeEventListener("contextmenu", h.onContextMenu);
      (this as any)._handlers = undefined;
    }
    this.domElement = null;
  }

  dispose() {
    this.detach();
  }

  isInteracting(): boolean {
    return this.isPointerDown;
  }

  update(_: number) {
    // Currently immediate application; left for future damping integration
  }

  orbit(deltaXpx: number, deltaYpx: number, viewportWidth?: number, viewportHeight?: number) {
    const w = viewportWidth ?? this.domElement?.clientWidth ?? 1;
    const h = viewportHeight ?? this.domElement?.clientHeight ?? 1;
    const nx = deltaXpx / Math.max(1, w);
    const ny = deltaYpx / Math.max(1, h);
    const dYaw = this.opts.rotateSpeed * nx * Math.PI * 2;
    const dPitch = this.opts.rotateSpeed * ny * Math.PI;
    this.orbitByAngles(dYaw, dPitch);
  }

  orbitByAngles(deltaYaw: number, deltaPitch: number) {
    this.yaw += deltaYaw;
    this.pitch += deltaPitch;
    this.pitch = Math.max(this.opts.minPolarAngle, Math.min(this.opts.maxPolarAngle, this.pitch));
    this.applyCamera();
  }

  panPixels(deltaXpx: number, deltaYpx: number, viewportWidth?: number, viewportHeight?: number) {
    const h = viewportHeight ?? this.domElement?.clientHeight ?? 1;
    const aspect = (viewportWidth ?? this.domElement?.clientWidth ?? h) / h;
    const fov = this.camera.fov;
    const worldPerScreenHeight = 2 * this.distance * Math.tan(fov / 2);
    const worldPerPixel = worldPerScreenHeight / Math.max(1, h);
    const moveX = -deltaXpx * worldPerPixel * this.opts.panSpeed * aspect;
    const moveY = deltaYpx * worldPerPixel * this.opts.panSpeed;
    this.panWorld(moveX, moveY);
  }

  panWorld(deltaRight: number, deltaUp: number) {
    const forward = vec3.fromValues(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    vec3.normalize(forward, forward);
    const worldUp = vec3.fromValues(0, 1, 0);
    const right = vec3.create();
    vec3.cross(right, forward, worldUp);
    vec3.normalize(right, right);
    const up = vec3.create();
    vec3.cross(up, right, forward);
    vec3.normalize(up, up);
    const pan = vec3.create();
    vec3.scaleAndAdd(pan, pan, right, deltaRight);
    vec3.scaleAndAdd(pan, pan, up, deltaUp);
    vec3.add(this.target, this.target, pan);
    this.applyCamera();
  }

  /**
   * Move camera and target in local camera frame.
   * forward: +forward moves in the view direction on the horizontal plane (ignoring pitch),
   * right: +right strafes right, up: +up moves along world up.
   */
  moveLocal(forward: number, rightAmount: number, upAmount: number) {
    // Forward on horizontal plane (ignore pitch) so vertical is controlled by Space/Shift
    const forwardHoriz = vec3.fromValues(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    vec3.normalize(forwardHoriz, forwardHoriz);
    const worldUp = vec3.fromValues(0, 1, 0);
    const right = vec3.create();
    vec3.cross(right, forwardHoriz, worldUp); // right = forward x up
    vec3.normalize(right, right);
    const delta = vec3.create();
    vec3.scaleAndAdd(delta, delta, forwardHoriz, forward);
    vec3.scaleAndAdd(delta, delta, right, rightAmount);
    vec3.scaleAndAdd(delta, delta, worldUp, upAmount);
    vec3.add(this.target, this.target, delta);
    this.applyCamera();
  }

  dollyScale(scale: number) {
    this.distance *= scale;
    this.distance = Math.max(this.opts.minDistance, Math.min(this.opts.maxDistance, this.distance));
    this.applyCamera();
  }

  /**
   * Zoom while keeping the world point under the cursor stable on the target plane.
   * offsetXpx/offsetYpx are pixel offsets from the viewport center (right/down positive).
   */
  dollyAtPointer(scale: number, offsetXpx: number, offsetYpx: number, viewportWidth?: number, viewportHeight?: number) {
    const w = viewportWidth ?? this.domElement?.clientWidth ?? 1;
    const h = viewportHeight ?? this.domElement?.clientHeight ?? 1;
    const aspect = w / Math.max(1, h);
    const oldDistance = this.distance;
    // Clamp new distance first
    let newDistance = oldDistance * scale;
    newDistance = Math.max(this.opts.minDistance, Math.min(this.opts.maxDistance, newDistance));

    // World size per pixel at old/new distances (on plane through target perpendicular to view)
    const worldPerScreenHeightOld = 2 * oldDistance * Math.tan(this.camera.fov / 2);
    const worldPerPixelOld = worldPerScreenHeightOld / Math.max(1, h);
    const worldPerScreenHeightNew = 2 * newDistance * Math.tan(this.camera.fov / 2);
    const worldPerPixelNew = worldPerScreenHeightNew / Math.max(1, h);

    // Compute how much the projected point moves in world space due to distance change
    const offsetRightOld = -offsetXpx * worldPerPixelOld * aspect;
    const offsetUpOld = offsetYpx * worldPerPixelOld;
    const offsetRightNew = -offsetXpx * worldPerPixelNew * aspect;
    const offsetUpNew = offsetYpx * worldPerPixelNew;

    // Delta to keep the same point under cursor after zoom
    const deltaRight = offsetRightOld - offsetRightNew;
    const deltaUp = offsetUpOld - offsetUpNew;
    // Apply pan in world space (no panSpeed scaling here)
    this.panWorld(deltaRight, deltaUp);

    // Finally apply the dolly
    this.distance = newDistance;
    this.applyCamera();
  }

  setTarget(x: number, y: number, z: number) {
    this.target[0] = x; this.target[1] = y; this.target[2] = z;
    this.applyCamera();
  }

  setDistance(distance: number) {
    this.distance = Math.max(this.opts.minDistance, Math.min(this.opts.maxDistance, distance));
    this.applyCamera();
  }

  setYawPitch(yaw: number, pitch: number) {
    this.yaw = yaw;
    this.pitch = Math.max(this.opts.minPolarAngle, Math.min(this.opts.maxPolarAngle, pitch));
    this.applyCamera();
  }

  private syncFromCamera() {
    const dir = vec3.fromValues(
      this.camera.position[0] - this.camera.target[0],
      this.camera.position[1] - this.camera.target[1],
      this.camera.position[2] - this.camera.target[2]
    );
    const d = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    this.distance = d;
    vec3.scale(dir, dir, 1 / d);
    const yaw = Math.atan2(dir[0], dir[2]);
    const pitch = Math.asin(dir[1]);
    this.yaw = yaw;
    this.pitch = Math.max(this.opts.minPolarAngle, Math.min(this.opts.maxPolarAngle, pitch));
    this.target[0] = this.camera.target[0];
    this.target[1] = this.camera.target[1];
    this.target[2] = this.camera.target[2];
    this.applyCamera();
  }

  private applyCamera() {
    const cosPitch = Math.cos(this.pitch);
    const dir = vec3.fromValues(
      Math.sin(this.yaw) * cosPitch,
      Math.sin(this.pitch),
      Math.cos(this.yaw) * cosPitch
    );
    const pos = vec3.create();
    vec3.scaleAndAdd(pos, this.target, dir, this.distance);
    this.camera.position = pos as unknown as Float32Array;
    this.camera.target = this.target as unknown as Float32Array;
  }
}


