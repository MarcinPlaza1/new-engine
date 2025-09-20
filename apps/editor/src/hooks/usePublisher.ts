import { useCallback, useState } from "react";
import type { SceneDescriptor } from "@ugc/types";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000/api";

interface PublishResult {
  buildId: string;
  status: string;
}

export function usePublisher() {
  const [status, setStatus] = useState<"idle" | "publishing" | "success" | "error">("idle");
  const [lastResult, setLastResult] = useState<PublishResult | null>(null);

  const publishScene = useCallback(async (scene: SceneDescriptor) => {
    setStatus("publishing");
    try {
      const response = await fetch(`${API_BASE}/publishing/experiences`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          experienceId: scene.id,
          ownerId: "acc-001",
          title: scene.name,
          tags: ["singleplayer", "ugc"],
          thumbnailUrl: `/static/thumbnails/${scene.id}.png`,
          playUrl: `/experiences/${scene.id}`,
          version: Date.now(),
        }),
      });

      if (!response.ok) {
        throw new Error(`Publishing failed with status ${response.status}`);
      }
      const data = (await response.json()) as PublishResult;
      setLastResult(data);
      setStatus("success");
      return data;
    } catch (error) {
      console.error(error);
      setStatus("error");
      throw error;
    }
  }, []);

  return { publishScene, status, lastResult };
}
