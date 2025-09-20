import { writeFileSync, mkdirSync } from "fs";
import { resolve } from "path";
import type { SceneDescriptor } from "@ugc/types";

const outputDir = resolve(process.cwd(), "dist", "samples", "starter");

const scene: SceneDescriptor = {
  id: "starter",
  name: "Starter Experience",
  entities: [
    {
      id: "cube",
      name: "Rotating Cube",
      primitive: "cube",
      transform: {
        position: [0, 0.6, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      color: [0.3, 0.9, 0.8],
      script: `export function onUpdate(dt, entity) {\n  entity.rotateY(dt * 0.8);\n}`,
    },
  ],
};

mkdirSync(outputDir, { recursive: true });
writeFileSync(resolve(outputDir, "scene.json"), JSON.stringify(scene, null, 2));

writeFileSync(
  resolve(outputDir, "manifest.json"),
  JSON.stringify(
    {
      id: scene.id,
      title: scene.name,
      version: 1,
      bundles: [
        {
          path: "scene.json",
          contentType: "application/json",
        },
      ],
    },
    null,
    2
  )
);

console.log(`Sample scene written to ${outputDir}`);
