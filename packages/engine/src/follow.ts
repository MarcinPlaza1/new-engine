import type { Vec3 } from "./physics";

export interface FollowParams {
  offset?: Vec3; // world-space offset from target
  smooth?: number; // exponential smoothing factor (1/s)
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


