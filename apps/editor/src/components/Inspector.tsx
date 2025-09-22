import { useCallback, useMemo, useEffect, useState } from "react";
import { shallow } from "zustand/shallow";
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
  const { entity, assetBaseUrl } = useEditorStore(
    (state) => {
      const e = selectSelectedEntity(state);
      return {
        entity: e
          ? {
              id: e.id,
              name: e.name,
              primitive: e.primitive,
              mesh: e.mesh ? { uri: e.mesh.uri } : undefined,
              transform: e.transform,
              material: e.material,
              color: e.color,
            }
          : null,
        assetBaseUrl: selectActiveScene(state)?.assetBaseUrl,
      };
    },
    shallow
  );
  const updateTransform = useEditorStore((state) => state.updateEntityTransform);
  const updateMaterial = useEditorStore((state) => state.updateEntityMaterial);
  const setEntityPrimitive = useEditorStore((state) => state.setEntityPrimitive);
  const setEntityMesh = useEditorStore((state) => state.setEntityMesh);

  // Local raw state to allow temporary non-numeric input and committing onBlur
  const [rawValues, setRawValues] = useState<Record<string, string | undefined>>({});
  const setRawValue = useCallback((key: string, value: string) => {
    setRawValues((prev) => ({ ...prev, [key]: value }));
  }, []);
  const clearRawValue = useCallback((key: string) => {
    setRawValues((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  useEffect(() => {
    // Reset raw edits when switching selected entity
    setRawValues({});
  }, [entity?.id]);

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

  const manifest = useAssetManifest(assetBaseUrl);
  const meshAssets = useMemo(
    () => manifest.assets.filter((asset) => asset.path.endsWith(".mesh.json")),
    [manifest.assets]
  );

  // Normalize mesh paths so select value matches option values
  const meshOptions = useMemo(
    () =>
      meshAssets.map((asset) => ({
        label: asset.path,
        value: assetBaseUrl
          ? new URL(asset.path, assetBaseUrl).toString()
          : asset.path,
      })),
    [meshAssets, assetBaseUrl]
  );

  const selectedMeshValue = useMemo(() => {
    const uri = entity?.mesh?.uri ?? "";
    if (!uri) return "";
    try {
      return assetBaseUrl
        ? new URL(uri, assetBaseUrl).toString()
        : uri;
    } catch {
      return uri;
    }
  }, [entity?.mesh?.uri, assetBaseUrl]);

  const keyForTransform = useCallback(
    (type: "position" | "rotation" | "scale", index: number) => `t.${type}.${index}`,
    []
  );
  const commitTransformChange = useCallback(
    (type: "position" | "rotation" | "scale", index: number) => {
      if (!entity) return;
      const key = keyForTransform(type, index);
      const raw = rawValues[key];
      if (raw === undefined) return; // nothing to commit
      const parsed = Number.parseFloat(raw);
      const numeric = Number.isFinite(parsed) ? parsed : 0;
      const src = entity.transform[type];
      const next: [number, number, number] = [
        index === 0 ? numeric : src[0],
        index === 1 ? numeric : src[1],
        index === 2 ? numeric : src[2],
      ];
      updateTransform(entity.id, { [type]: next } as any);
      clearRawValue(key);
    },
    [entity, keyForTransform, rawValues, updateTransform, clearRawValue]
  );

  const keyForMatScalar = useCallback(
    (field: "metallic" | "roughness" | "ambientOcclusion" | "baseColorAlpha") => `m.${field}`,
    []
  );
  const commitMaterialScalar = useCallback(
    (field: "metallic" | "roughness" | "ambientOcclusion" | "baseColorAlpha") => {
      if (!entity || !material) return;
      const key = keyForMatScalar(field);
      const raw = rawValues[key];
      if (raw === undefined) return;
      const parsed = Number.parseFloat(raw);
      const numeric = Number.isFinite(parsed) ? parsed : 0;
      const clampedValue = clamp(numeric, 0, 1);
      updateMaterial(entity.id, { [field]: clampedValue });
      clearRawValue(key);
    },
    [entity, material, rawValues, updateMaterial, keyForMatScalar, clearRawValue]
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

  const keyForMatColor = useCallback(
    (field: "baseColor" | "emissiveColor", index: number) => `m.${field}.${index}`,
    []
  );
  const commitMaterialColor = useCallback(
    (field: "baseColor" | "emissiveColor", index: number) => {
      if (!entity || !material) return;
      const key = keyForMatColor(field, index);
      const raw = rawValues[key];
      if (raw === undefined) return;
      const parsed = Number.parseFloat(raw);
      const numeric = Number.isFinite(parsed) ? parsed : 0;
      const clampedValue = field === "emissiveColor" ? clamp(numeric, 0, 5) : clamp(numeric, 0, 1);
      const current = [...(field === "baseColor" ? material.baseColor : material.emissiveColor)] as [
        number,
        number,
        number
      ];
      current[index] = clampedValue;
      updateMaterial(entity.id, { [field]: current });
      clearRawValue(key);
    },
    [entity, material, rawValues, updateMaterial, keyForMatColor, clearRawValue]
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
                          value={rawValues[keyForTransform(type, index)] ?? String(entity.transform[type][index])}
                      step={type === "rotation" ? 0.1 : 0.05}
                          onChange={(event) => setRawValue(keyForTransform(type, index), event.target.value)}
                          onBlur={() => commitTransformChange(type, index)}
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
          {!assetBaseUrl ? (
            <div style={{ fontSize: 11, color: "#6f6f6f" }}>Configure an asset base to enable mesh imports.</div>
          ) : manifest.loading ? (
            <div style={{ fontSize: 11, color: "#6f6f6f" }}>Loading manifest...</div>
          ) : manifest.error ? (
            <div style={{ fontSize: 11, color: "#ff7676" }}>{manifest.error}</div>
          ) : meshAssets.length === 0 ? (
            <div style={{ fontSize: 11, color: "#6f6f6f" }}>No mesh assets detected in manifest.</div>
          ) : (
            <select
              value={selectedMeshValue}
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
              {meshOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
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
          <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
            <span style={{ color: "#9c9c9c", fontSize: 11 }}>PRESETS</span>
            {([
              { name: "stone", baseColor: [0.55, 0.55, 0.6], metallic: 0.0, roughness: 0.85 },
              { name: "grass", baseColor: [0.25, 0.6, 0.28], metallic: 0.0, roughness: 0.9 },
              { name: "sand", baseColor: [0.86, 0.78, 0.58], metallic: 0.0, roughness: 0.85 },
              { name: "metal", baseColor: [0.7, 0.72, 0.75], metallic: 0.9, roughness: 0.2 },
              { name: "wood", baseColor: [0.55, 0.35, 0.2], metallic: 0.0, roughness: 0.7 },
              { name: "emissive", baseColor: [0.1, 0.8, 1.0], metallic: 0.0, roughness: 0.1 },
            ] as { name: string; baseColor: [number, number, number]; metallic: number; roughness: number }[]).map((p) => (
              <button
                key={p.name}
                onClick={() => {
                  if (!entity) return;
                  const next = { baseColor: p.baseColor, metallic: p.metallic, roughness: p.roughness } as const;
                  if (p.name === "emissive") {
                    updateMaterial(entity.id, {
                      ...next,
                      emissiveColor: [p.baseColor[0], p.baseColor[1], p.baseColor[2]],
                    });
                  } else {
                    updateMaterial(entity.id, next);
                  }
                }}
                style={{
                  padding: "4px 8px",
                  borderRadius: 4,
                  border: "1px solid #2f2f2f",
                  background: "#1f1f1f",
                  color: "#cacaca",
                  cursor: "pointer",
                  fontSize: 11,
                  textTransform: "capitalize",
                }}
                title={`Apply ${p.name} preset`}
              >{p.name}</button>
            ))}
            <span style={{ color: "#9c9c9c", marginLeft: 8, fontSize: 11 }}>ROUGH</span>
            <input
              type="range"
              min={0.04}
              max={1}
              step={0.01}
              value={material.roughness}
              onChange={(e) => {
                if (!entity) return;
                const rough = parseFloat(e.currentTarget.value);
                updateMaterial(entity.id, { roughness: rough });
              }}
              title="Quick roughness"
            />
          </div>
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
                      value={rawValues[keyForMatColor("baseColor", index)] ?? String(material.baseColor[index])}
                      onChange={(event) => setRawValue(keyForMatColor("baseColor", index), event.target.value)}
                      onBlur={() => commitMaterialColor("baseColor", index)}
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
              value={rawValues[keyForMatScalar("baseColorAlpha")] ?? String(material.baseColorAlpha)}
              onChange={(event) => setRawValue(keyForMatScalar("baseColorAlpha"), event.target.value)}
              onBlur={() => commitMaterialScalar("baseColorAlpha")}
            />
          </PropertyRow>
          <PropertyRow label="METALLIC">
            <Input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={rawValues[keyForMatScalar("metallic")] ?? String(material.metallic)}
              onChange={(event) => setRawValue(keyForMatScalar("metallic"), event.target.value)}
              onBlur={() => commitMaterialScalar("metallic")}
            />
          </PropertyRow>
          <PropertyRow label="ROUGHNESS">
            <Input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={rawValues[keyForMatScalar("roughness")] ?? String(material.roughness)}
              onChange={(event) => setRawValue(keyForMatScalar("roughness"), event.target.value)}
              onBlur={() => commitMaterialScalar("roughness")}
            />
          </PropertyRow>
          <PropertyRow label="AMBIENT">
            <Input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={rawValues[keyForMatScalar("ambientOcclusion")] ?? String(material.ambientOcclusion)}
              onChange={(event) => setRawValue(keyForMatScalar("ambientOcclusion"), event.target.value)}
              onBlur={() => commitMaterialScalar("ambientOcclusion")}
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
                      step={0.05}
                      title="0–5"
                      value={rawValues[keyForMatColor("emissiveColor", index)] ?? String(material.emissiveColor[index])}
                      onChange={(event) => setRawValue(keyForMatColor("emissiveColor", index), event.target.value)}
                      onBlur={() => commitMaterialColor("emissiveColor", index)}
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
