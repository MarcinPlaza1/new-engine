import type { Vec3 } from "./physics";
import { ddaCoarse, type BlockAccessor } from "@ugc/voxels";

export interface FollowParams {
  offset?: Vec3; // world-space offset from target
  smooth?: number; // exponential smoothing factor (1/s)
  // Optional camera collision against voxel world (coarse blocks)
  collide?: {
    enabled?: boolean;
    radius?: number; // camera radius for backoff from hit
    minDistance?: number; // minimum distance from target even when occluded
    backoff?: number; // extra epsilon to avoid z-fighting
  };
}

export function expSmoothingFactor(smooth: number, dt: number): number {
  const k = Math.max(0, smooth);
  const t = Math.max(0, dt);
  // 1 - e^{-k * dt}
  return 1 - Math.exp(-k * t);
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

/**
 * Compute next camera position/target following a target point using world-space offset and exponential smoothing.
 */
export function computeFollowCamera(
  currentCameraPos: Vec3,
  currentCameraTarget: Vec3,
  targetWorldPos: Vec3,
  params: FollowParams | undefined,
  dt: number
): { nextPos: Vec3; nextTarget: Vec3 } {
  const offset = (params?.offset ?? [0, 2, -6]) as Vec3;
  const smooth = params?.smooth ?? 12;
  const desiredTarget: Vec3 = [targetWorldPos[0], targetWorldPos[1], targetWorldPos[2]];
  const desiredPos: Vec3 = [
    targetWorldPos[0] + offset[0],
    targetWorldPos[1] + offset[1],
    targetWorldPos[2] + offset[2],
  ];
  const k = expSmoothingFactor(smooth, dt);
  return {
    nextPos: lerpVec3(currentCameraPos, desiredPos, k),
    nextTarget: lerpVec3(currentCameraTarget, desiredTarget, k),
  };
}

/**
 * Variant of follow camera that clamps desired position along the target->camera ray if obstructed by coarse voxels.
 */
export function computeFollowCameraCollide(
  currentCameraPos: Vec3,
  currentCameraTarget: Vec3,
  targetWorldPos: Vec3,
  params: FollowParams | undefined,
  dt: number,
  blockAccessor: BlockAccessor | null | undefined
): { nextPos: Vec3; nextTarget: Vec3 } {
  const offset = (params?.offset ?? [0, 2, -6]) as Vec3;
  const smooth = params?.smooth ?? 12;
  const collide = params?.collide ?? {};
  const desiredTarget: Vec3 = [targetWorldPos[0], targetWorldPos[1], targetWorldPos[2]];
  const desiredPos: Vec3 = [
    targetWorldPos[0] + offset[0],
    targetWorldPos[1] + offset[1],
    targetWorldPos[2] + offset[2],
  ];

  let goalPos: Vec3 = desiredPos;
  if (collide?.enabled && blockAccessor) {
    const dir: Vec3 = [
      desiredPos[0] - targetWorldPos[0],
      desiredPos[1] - targetWorldPos[1],
      desiredPos[2] - targetWorldPos[2],
    ];
    const dist = Math.hypot(dir[0], dir[1], dir[2]);
    if (dist > 1e-5) {
      const inv = 1 / dist;
      const d: Vec3 = [dir[0] * inv, dir[1] * inv, dir[2] * inv];
      const hit = ddaCoarse({ origin: [targetWorldPos[0], targetWorldPos[1], targetWorldPos[2]], direction: [d[0], d[1], d[2]], tMin: 0, tMax: dist }, blockAccessor);
      const radius = collide.radius ?? 0.25;
      const minDist = Math.max(0, collide.minDistance ?? 0.5);
      const backoff = collide.backoff ?? 0.05;
      let allowed = dist;
      if (hit) {
        allowed = Math.max(minDist, Math.max(0, hit.t - radius - backoff));
      } else {
        allowed = Math.max(minDist, dist);
      }
      goalPos = [
        targetWorldPos[0] + d[0] * allowed,
        targetWorldPos[1] + d[1] * allowed,
        targetWorldPos[2] + d[2] * allowed,
      ];
    }
  }

  const k = expSmoothingFactor(smooth, dt);
  return {
    nextPos: lerpVec3(currentCameraPos, goalPos, k),
    nextTarget: lerpVec3(currentCameraTarget, desiredTarget, k),
  };
}


