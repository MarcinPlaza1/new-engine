import { useCallback, useMemo } from "react";
import type { PrimitiveType } from "@ugc/types";
import { PropertyRow, Input } from "@ugc/ui";
import { useEditorStore, selectActiveScene, selectSelectedEntity } from "@ugc/state";
import { useAssetManifest } from "../hooks/useAssetManifest";

const primitiveOptions: PrimitiveType[] = ["cube", "plane", "sphere", "cylinder", "cone", "torus"];
const axis = ["X", "Y", "Z"] as const;
const colorAxis = ["R", "G", "B"] as const;

function clamp(value: number, min: number, max: number) {
  if (Number.isNaN(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

export function Inspector() {
  const entity = useEditorStore(selectSelectedEntity);
  const activeScene = useEditorStore(selectActiveScene);
  const updateTransform = useEditorStore((state) => state.updateEntityTransform);
  const updateMaterial = useEditorStore((state) => state.updateEntityMaterial);
  const setEntityPrimitive = useEditorStore((state) => state.setEntityPrimitive);
  const setEntityMesh = useEditorStore((state) => state.setEntityMesh);

  const material = useMemo(() => {
    if (!entity) {
      return null;
    }
    const baseColor = entity.material?.baseColor ?? entity.color ?? ([0.8, 0.8, 0.8] as [number, number, number]);
    const emissive = entity.material?.emissiveColor ?? ([0, 0, 0] as [number, number, number]);
    return {
      baseColor,
      baseColorAlpha: entity.material?.baseColorAlpha ?? 1,
      metallic: entity.material?.metallic ?? 0,
      roughness: entity.material?.roughness ?? 0.7,
      ambientOcclusion: entity.material?.ambientOcclusion ?? 1,
      emissiveColor: emissive,
    };
  }, [entity]);

  const manifest = useAssetManifest(activeScene?.assetBaseUrl);
  const meshAssets = useMemo(
    () => manifest.assets.filter((asset) => asset.path.endsWith(".mesh.json")),
    [manifest.assets]
  );

  const handleTransformChange = useCallback(
    (type: "position" | "rotation" | "scale", index: number, value: string) => {
      if (!entity) {
        return;
      }
      const numeric = Number.parseFloat(value);
      if (Number.isNaN(numeric)) {
        return;
      }
      const next = [...entity.transform[type]] as [number, number, number];
      next[index] = numeric;
      updateTransform(entity.id, { [type]: next } as any);
    },
    [entity, updateTransform]
  );

  const handleMaterialScalarChange = useCallback(
    (
      field: "metallic" | "roughness" | "ambientOcclusion" | "baseColorAlpha",
      value: string
    ) => {
      if (!entity || !material) {
        return;
      }
      const numeric = Number.parseFloat(value);
      if (Number.isNaN(numeric)) {
        return;
      }
      const clampedValue = clamp(numeric, 0, 1);
      updateMaterial(entity.id, { [field]: clampedValue } as any);
    },
    [entity, material, updateMaterial]
  );

  const handlePrimitiveChange = useCallback(
    (value: string) => {
      if (!entity) {
        return;
      }
      if (!value) {
        setEntityPrimitive(entity.id, undefined);
        return;
      }
      setEntityPrimitive(entity.id, value as PrimitiveType);
    },
    [entity, setEntityPrimitive]
  );

  const handleMeshChange = useCallback(
    (value: string) => {
      if (!entity) {
        return;
      }
      if (!value) {
        setEntityMesh(entity.id, null);
        return;
      }
      setEntityMesh(entity.id, { uri: value, format: "mesh/json" });
    },
    [entity, setEntityMesh]
  );

  const handleMaterialColorChange = useCallback(
    (field: "baseColor" | "emissiveColor", index: number, value: string) => {
      if (!entity || !material) {
        return;
      }
      const numeric = Number.parseFloat(value);
      if (Number.isNaN(numeric)) {
        return;
      }
      const clampedValue = field === "emissiveColor" ? clamp(numeric, 0, 5) : clamp(numeric, 0, 1);
      const current = [...(field === "baseColor" ? material.baseColor : material.emissiveColor)] as [
        number,
        number,
        number
      ];
      current[index] = clampedValue;
      updateMaterial(entity.id, { [field]: current } as any);
    },
    [entity, material, updateMaterial]
  );

  if (!entity) {
    return (
      <div style={{ padding: 12, fontSize: 12, color: "#8a8a8a" }}>
        Select an object to inspect.
      </div>
    );
  }

  const typeLabel = entity.mesh ? "IMPORTED MESH" : entity.primitive?.toUpperCase() ?? "OBJECT";
  const detailLabel = entity.mesh?.uri ?? typeLabel;

  return (
    <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <h3 style={{ margin: 0, fontSize: 14 }}>{entity.name}</h3>
        <span style={{ fontSize: 11, color: "#8a8a8a" }}>{typeLabel}</span>
        {entity.mesh ? (
          <div style={{ fontSize: 10, color: "#6f6f6f", marginTop: 2 }}>{detailLabel}</div>
        ) : null}
      </div>
      <section>
        <h4 style={{ margin: "12px 0 6px", fontSize: 12, letterSpacing: 1, color: "#9c9c9c" }}>
          Transform
        </h4>
        {(["position", "rotation", "scale"] as const).map((type) => (
          <div key={type} style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: "#8a8a8a", marginBottom: 4, letterSpacing: 0.6 }}>
              {type.toUpperCase()}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {axis.map((axisLabel, index) => (
                <div key={axisLabel} style={{ flex: 1 }}>
                  <PropertyRow label={axisLabel}>
                    <Input
                      type="number"
                      value={entity.transform[type][index]}
                      step={type === "rotation" ? 0.1 : 0.05}
                      onChange={(event) => handleTransformChange(type, index, event.target.value)}
                    />
                  </PropertyRow>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
      <section>
        <h4 style={{ margin: "16px 0 6px", fontSize: 12, letterSpacing: 1, color: "#9c9c9c" }}>
          Geometry
        </h4>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: "#8a8a8a", marginBottom: 4, letterSpacing: 0.6 }}>
            PRIMITIVE
          </div>
          <select
            value={entity.primitive ?? ""}
            onChange={(event) => handlePrimitiveChange(event.target.value)}
            style={{
              width: "100%",
              backgroundColor: "#1f1f1f",
              border: "1px solid #2f2f2f",
              color: "#f4f4f4",
              borderRadius: 6,
              padding: "6px 8px",
              fontSize: 12,
            }}
          >
            <option value="">Default (auto)</option>
            {primitiveOptions.map((primitive) => (
              <option key={primitive} value={primitive}>
                {primitive.toUpperCase()} primitive
              </option>
            ))}
          </select>
        </div>
        <div>
          <div style={{ fontSize: 11, color: "#8a8a8a", marginBottom: 4, letterSpacing: 0.6 }}>
            PIPELINE MESH
          </div>
          {!activeScene?.assetBaseUrl ? (
            <div style={{ fontSize: 11, color: "#6f6f6f" }}>Configure an asset base to enable mesh imports.</div>
          ) : manifest.loading ? (
            <div style={{ fontSize: 11, color: "#6f6f6f" }}>Loading manifest...</div>
          ) : manifest.error ? (
            <div style={{ fontSize: 11, color: "#ff7676" }}>{manifest.error}</div>
          ) : meshAssets.length === 0 ? (
            <div style={{ fontSize: 11, color: "#6f6f6f" }}>No mesh assets detected in manifest.</div>
          ) : (
            <select
              value={entity.mesh?.uri ?? ""}
              onChange={(event) => handleMeshChange(event.target.value)}
              style={{
                width: "100%",
                backgroundColor: "#1f1f1f",
                border: "1px solid #2f2f2f",
                color: "#f4f4f4",
                borderRadius: 6,
                padding: "6px 8px",
                fontSize: 12,
              }}
            >
              <option value="">Primitive only</option>
              {meshAssets.map((asset) => (
                <option key={asset.path} value={asset.path}>
                  {asset.path}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>
      {material ? (
        <section>
          <h4 style={{ margin: "16px 0 6px", fontSize: 12, letterSpacing: 1, color: "#9c9c9c" }}>
            Material
          </h4>
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: "#8a8a8a", marginBottom: 4, letterSpacing: 0.6 }}>
              BASE COLOR
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {colorAxis.map((axisLabel, index) => (
                <div key={axisLabel} style={{ flex: 1 }}>
                  <PropertyRow label={axisLabel}>
                    <Input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={material.baseColor[index]}
                      onChange={(event) =>
                        handleMaterialColorChange("baseColor", index, event.target.value)
                      }
                    />
                  </PropertyRow>
                </div>
              ))}
            </div>
          </div>
          <PropertyRow label="ALPHA">
            <Input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={material.baseColorAlpha}
              onChange={(event) => handleMaterialScalarChange("baseColorAlpha", event.target.value)}
            />
          </PropertyRow>
          <PropertyRow label="METALLIC">
            <Input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={material.metallic}
              onChange={(event) => handleMaterialScalarChange("metallic", event.target.value)}
            />
          </PropertyRow>
          <PropertyRow label="ROUGHNESS">
            <Input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={material.roughness}
              onChange={(event) => handleMaterialScalarChange("roughness", event.target.value)}
            />
          </PropertyRow>
          <PropertyRow label="AMBIENT">
            <Input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={material.ambientOcclusion}
              onChange={(event) => handleMaterialScalarChange("ambientOcclusion", event.target.value)}
            />
          </PropertyRow>
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 11, color: "#8a8a8a", marginBottom: 4, letterSpacing: 0.6 }}>
              EMISSIVE
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {colorAxis.map((axisLabel, index) => (
                <div key={axisLabel} style={{ flex: 1 }}>
                  <PropertyRow label={axisLabel}>
                    <Input
                      type="number"
                      min={0}
                      max={5}
                      step={0.1}
                      value={material.emissiveColor[index]}
                      onChange={(event) =>
                        handleMaterialColorChange("emissiveColor", index, event.target.value)
                      }
                    />
                  </PropertyRow>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
