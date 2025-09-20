import { useEffect, useMemo, useState } from "react";
import type { SceneDescriptor } from "@ugc/types";
import { RuntimeCanvas } from "./runtime-canvas";

type ManifestBundle = {
  path: string;
  contentType?: string;
};

interface ExperienceManifest {
  id?: string;
  title?: string;
  version?: number;
  bundles?: ManifestBundle[];
  assetBaseUrl?: string;
  scene?: SceneDescriptor;
}

interface ManifestMeta {
  url: string;
  host?: string;
  version?: number;
  id?: string;
}

const starterScene: SceneDescriptor = {
  id: "starter",
  name: "Starter Experience",
  assetBaseUrl: "/assets",
  entities: [
    {
      id: "runtime-cube",
      name: "Radiant Cube",
      primitive: "cube",
      transform: {
        position: [-2, 0.6, 0],
        rotation: [0, 0, 0],
        scale: [1.2, 1.2, 1.2],
      },
      script: `export function onUpdate(dt, entity) {\n  entity.rotateY(dt * 0.6);\n}`,
      material: {
        baseColor: [0.92, 0.32, 0.2],
        baseColorAlpha: 1,
        metallic: 0.2,
        roughness: 0.35,
        ambientOcclusion: 1,
        emissiveColor: [0.04, 0.02, 0.02],
      },
    },
    {
      id: "runtime-sphere",
      name: "Chrome Sphere",
      primitive: "sphere",
      transform: {
        position: [0, 0.75, -1.2],
        rotation: [0, 0, 0],
        scale: [1.1, 1.1, 1.1],
      },
      script: `export function onUpdate(dt, entity) {\n  entity.rotateY(dt * 0.3);\n}`,
      material: {
        baseColor: [0.25, 0.6, 0.95],
        baseColorAlpha: 1,
        metallic: 0.92,
        roughness: 0.18,
        ambientOcclusion: 1,
        emissiveColor: [0.01, 0.02, 0.08],
      },
    },
    {
      id: "runtime-imported",
      name: "Imported Torus",
      mesh: { uri: "meshes/torus.mesh.json" },
      transform: {
        position: [0, 0.35, 1.6],
        rotation: [1.5708, 0, 0],
        scale: [1.4, 1.4, 1.4],
      },
      script: `export function onUpdate(dt, entity) {\n  entity.rotateY(dt * 0.9);\n}`,
      material: {
        baseColor: [0.98, 0.85, 0.45],
        baseColorAlpha: 1,
        metallic: 0.5,
        roughness: 0.24,
        ambientOcclusion: 1,
        emissiveColor: [0.08, 0.06, 0.01],
      },
    },
    {
      id: "runtime-ground",
      name: "Ground",
      primitive: "plane",
      transform: {
        position: [0, -0.5, 0],
        rotation: [0, 0, 0],
        scale: [10, 0.1, 10],
      },
      script: "",
      material: {
        baseColor: [0.08, 0.09, 0.1],
        baseColorAlpha: 1,
        metallic: 0,
        roughness: 0.95,
        ambientOcclusion: 1,
        emissiveColor: [0, 0, 0],
      },
    },
  ],
};

function pickManifestUrl(): string | null {
  const searchParams = new URLSearchParams(window.location.search);
  const queryCandidate = searchParams.get("manifest") ?? searchParams.get("manifestUrl");

  let hashCandidate: string | null = null;
  if (window.location.hash.length > 1) {
    const hashParams = new URLSearchParams(window.location.hash.substring(1));
    hashCandidate = hashParams.get("manifest") ?? hashParams.get("manifestUrl");
  }

  const envManifest =
    typeof import.meta !== "undefined"
      ? ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_RUNTIME_MANIFEST_URL ??
          undefined)
      : undefined;

  const candidate = queryCandidate ?? hashCandidate ?? envManifest;
  if (!candidate) {
    return null;
  }
  try {
    return new URL(candidate, window.location.href).toString();
  } catch {
    return candidate;
  }
}

function resolveSceneBundle(manifest: ExperienceManifest): ManifestBundle | undefined {
  if (!Array.isArray(manifest.bundles)) {
    return undefined;
  }
  return manifest.bundles.find((bundle) => {
    if (!bundle.path) {
      return false;
    }
    if (bundle.contentType) {
      const normalized = bundle.contentType.toLowerCase();
      if (normalized.includes("scene")) {
        return true;
      }
    }
    return /scene\.json$/i.test(bundle.path);
  });
}

function resolveAbsoluteUrl(target: string, base: string): string {
  try {
    return new URL(target, base).toString();
  } catch {
    return target;
  }
}

function safeGetHost(url: string): string | undefined {
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

function useRuntimeScene(fallbackScene: SceneDescriptor) {
  const manifestUrl = useMemo(pickManifestUrl, []);
  const [scene, setScene] = useState<SceneDescriptor | null>(() => (manifestUrl ? null : fallbackScene));
  const [loading, setLoading] = useState<boolean>(Boolean(manifestUrl));
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState<string>(manifestUrl ? "Loading experience" : fallbackScene.name);
  const [manifestMeta, setManifestMeta] = useState<ManifestMeta | null>(
    manifestUrl ? { url: manifestUrl, host: safeGetHost(manifestUrl) } : null
  );

  useEffect(() => {
    if (!manifestUrl) {
      setScene(fallbackScene);
      setTitle(fallbackScene.name);
      setLoading(false);
      setError(null);
      setManifestMeta(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    setLoading(true);
    setError(null);
    setScene(null);
    setManifestMeta({ url: manifestUrl, host: safeGetHost(manifestUrl) });

    (async () => {
      try {
        const manifestResponse = await fetch(manifestUrl, { signal: controller.signal });
        if (!manifestResponse.ok) {
          throw new Error(`Failed to fetch manifest (${manifestResponse.status})`);
        }
        const manifest = (await manifestResponse.json()) as ExperienceManifest;
        if (cancelled) {
          return;
        }

        const resolvedManifestUrl = manifestResponse.url || manifestUrl;
        const manifestBaseUrl = new URL("./", resolvedManifestUrl).toString();
        const manifestAssetsBase = manifest.assetBaseUrl
          ? resolveAbsoluteUrl(manifest.assetBaseUrl, manifestBaseUrl)
          : undefined;

        let descriptor: SceneDescriptor;
        if (manifest.scene) {
          descriptor = manifest.scene;
        } else {
          const sceneBundle = resolveSceneBundle(manifest);
          if (!sceneBundle) {
            throw new Error("Manifest does not reference a scene bundle");
          }
          const sceneUrl = resolveAbsoluteUrl(sceneBundle.path, manifestBaseUrl);
          const sceneResponse = await fetch(sceneUrl, { signal: controller.signal });
          if (!sceneResponse.ok) {
            throw new Error(`Failed to fetch scene (${sceneResponse.status})`);
          }
          descriptor = (await sceneResponse.json()) as SceneDescriptor;
        }

        if (cancelled) {
          return;
        }

        const sceneAssetBase = descriptor.assetBaseUrl
          ? resolveAbsoluteUrl(descriptor.assetBaseUrl, manifestAssetsBase ?? manifestBaseUrl)
          : manifestAssetsBase ?? manifestBaseUrl;

        const normalizedScene: SceneDescriptor = {
          ...descriptor,
          assetBaseUrl: sceneAssetBase,
          entities: Array.isArray(descriptor.entities) ? descriptor.entities : [],
        };

        setScene(normalizedScene);
        setTitle(manifest.title ?? normalizedScene.name);
        setManifestMeta({
          url: resolvedManifestUrl,
          host: safeGetHost(resolvedManifestUrl),
          version: typeof manifest.version === "number" ? manifest.version : undefined,
          id: manifest.id,
        });
        setLoading(false);
        setError(null);
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        console.error("Runtime manifest load failed:", err);
        setScene(null);
        setLoading(false);
        setTitle("Manifest error");
        setError(err instanceof Error ? err.message : String(err));
        setManifestMeta({ url: manifestUrl, host: safeGetHost(manifestUrl) });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [manifestUrl, fallbackScene]);

  return { scene, loading, error, title, manifestMeta };
}

export function RuntimeApp() {
  const { scene, loading, error, title, manifestMeta } = useRuntimeScene(starterScene);

  const statusLabel = manifestMeta
    ? loading
      ? "Streaming manifest..."
      : error
      ? "Manifest error"
      : manifestMeta.version
      ? `Manifest v${manifestMeta.version}`
      : "Manifest ready"
    : "PBR preview build";

  const hostLabel = manifestMeta?.host && !loading ? ` | ${manifestMeta.host}` : "";

  return (
    <div
      style={{
        height: "100%",
        width: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <header
        style={{
          padding: "12px 18px",
          borderBottom: "1px solid #1f1f1f",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "rgba(0,0,0,0.6)",
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{title}</div>
          <div style={{ fontSize: 11, color: "#9c9c9c" }}>
            {statusLabel}
            {hostLabel}
          </div>
        </div>
        <div style={{ fontSize: 12, color: error ? "#ff7676" : "#9c9c9c" }}>
          {loading ? "Loading..." : error ? "Manifest error" : "Latency: ~24ms"}
        </div>
      </header>
      {scene ? (
        <RuntimeCanvas scene={scene} />
      ) : (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#050505",
            color: error ? "#ff7676" : "#9c9c9c",
            padding: 24,
            textAlign: "center",
            gap: 8,
            flexDirection: "column",
          }}
        >
          <div>{loading ? "Loading manifest..." : error ?? "Manifest unavailable"}</div>
          {manifestMeta?.url ? (
            <div style={{ fontSize: 11, color: "#ff9c9c" }}>{manifestMeta.url}</div>
          ) : null}
        </div>
      )}
    </div>
  );
}

