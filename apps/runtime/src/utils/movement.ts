export function rotateVectorByYaw(localX: number, localZ: number, yaw: number): { worldX: number; worldZ: number } {
  // Rotate on XZ plane by yaw (right-handed):
  // [worldX] = [ cos(yaw)  -sin(yaw) ] [localX]
  // [worldZ]   [ sin(yaw)   cos(yaw) ] [localZ]
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const worldX = localX * c - localZ * s;
  const worldZ = localX * s + localZ * c;
  return { worldX, worldZ };
}

export function normalize2(x: number, z: number): { x: number; z: number } {
  const len = Math.hypot(x, z) || 1;
  return { x: x / len, z: z / len };
}

export function moveTowards(current: number, target: number, maxDelta: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maxDelta) return target;
  return current + Math.sign(delta) * maxDelta;
}

/**
 * Accelerate current horizontal velocity towards target using separate accel/decel caps.
 */
export function accelerateTowardsXZ(
  currentX: number,
  currentZ: number,
  targetX: number,
  targetZ: number,
  dt: number,
  accel: number,
  decel: number
): { x: number; z: number } {
  const toX = targetX - currentX;
  const toZ = targetZ - currentZ;
  const dist = Math.hypot(toX, toZ);
  if (dist === 0) {
    // Decelerate to zero
    const speed = Math.hypot(currentX, currentZ);
    if (speed === 0) return { x: 0, z: 0 };
    const maxDelta = decel * dt;
    const k = Math.max(0, speed - maxDelta) / speed;
    return { x: currentX * k, z: currentZ * k };
  }
  const maxDelta = (Math.hypot(targetX, targetZ) > 0 ? accel : decel) * dt;
  if (dist <= maxDelta) return { x: targetX, z: targetZ };
  const k = maxDelta / dist;
  return { x: currentX + toX * k, z: currentZ + toZ * k };
}

export function expSmoothingFactor(smooth: number, dt: number): number {
  const k = Math.max(0, smooth);
  const t = Math.max(0, dt);
  return 1 - Math.exp(-k * t);
}

export function normalizeAngle(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a <= -Math.PI) a += Math.PI * 2;
  else if (a > Math.PI) a -= Math.PI * 2;
  return a;
}

export function moveTowardsAngle(current: number, target: number, maxDelta: number): number {
  const delta = normalizeAngle(target - current);
  const clamped = Math.abs(delta) <= maxDelta ? delta : Math.sign(delta) * maxDelta;
  return current + clamped;
}


