export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type Vec4 = [number, number, number, number];
export type Euler = [number, number, number];
export type PrimitiveType = "cube" | "plane" | "sphere" | "cylinder" | "cone" | "torus";

export interface TransformData {
  position: Vec3;
  rotation: Euler;
  scale: Vec3;
}

export interface MeshReference {
  /**
   * URI relative to the scene's asset base URL. Absolute URLs are permitted for remote bundles.
   */
  uri: string;
  /**
   * Provides a hint about the encoded mesh data. Currently only JSON meshes are supported.
   */
  format?: "mesh/json";
}

export interface PbrMaterialDescriptor {
  /** Linear RGB base color. */
  baseColor: Vec3;
  /** Optional alpha for the base color (defaults to opaque). */
  baseColorAlpha?: number;
  /** Metallic factor in [0, 1]. */
  metallic: number;
  /** Roughness factor in [0, 1]. */
  roughness: number;
  /** Ambient occlusion factor in [0, 1]. */
  ambientOcclusion: number;
  /** Optional emissive contribution. */
  emissiveColor?: Vec3;
}

export type MaterialDescriptor = PbrMaterialDescriptor;

export interface SceneEntityDescriptor {
  id: string;
  name: string;
  /** Primitive used when no mesh asset is supplied. */
  primitive?: PrimitiveType;
  /**
   * External mesh asset imported via the Rust pipeline. Takes precedence over the primitive.
   */
  mesh?: MeshReference;
  transform: TransformData;
  script: string;
  /**
   * Legacy flat color support. When provided and no material is attached the value is used
   * as a fallback base color.
   */
  color?: Vec3;
  material?: MaterialDescriptor;
  /** Optional physics configuration for this entity. */
  physics?: EntityPhysicsDescriptor;
}

export interface SceneDescriptor {
  id: string;
  name: string;
  /** Base URL used to resolve mesh and texture assets. */
  assetBaseUrl?: string;
  entities: SceneEntityDescriptor[];
  /** Optional scene-wide physics config. */
  physics?: { gravity?: Vec3; materials?: Record<string, PhysicsMaterial>; defaultMaterial?: string } | undefined;
}

export interface MeshAssetData {
  positions: number[];
  normals: number[];
  uvs?: number[];
  indices: number[];
}

export type PhysicsBodyType = "dynamic" | "fixed" | "kinematicPosition" | "kinematicVelocity";

export interface PhysicsColliderParams {
  restitution?: number;
  friction?: number;
  density?: number;
}

export type PhysicsColliderDescriptor =
  | ({ kind: "box"; halfExtents?: Vec3 } & PhysicsColliderParams)
  | ({ kind: "ball"; radius?: number } & PhysicsColliderParams)
  | ({ kind: "mesh"; useTrimesh?: boolean } & PhysicsColliderParams);

export interface EntityPhysicsDescriptor {
  body: PhysicsBodyType;
  collider?: PhysicsColliderDescriptor;
  /** Collision filtering: membership group bits and mask bits (0..65535). */
  groups?: { membership: number; mask: number };
  /** Material preset name or inline material values. */
  material?: string | PhysicsMaterial;
}

export interface PhysicsMaterial { friction: number; restitution: number }
