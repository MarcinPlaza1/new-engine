import { useEffect, useMemo, useState } from "react";

export interface ManifestAsset {
  path: string;
  size: number;
  hash: string;
}

export interface ManifestLoadState {
  assets: ManifestAsset[];
  version: number | null;
  loading: boolean;
  error: string | null;
}

interface BundleManifest {
  version: number;
  assets: ManifestAsset[];
}

function normalizeBaseUrl(assetBaseUrl?: string): string | undefined {
  if (!assetBaseUrl) {
    return undefined;
  }
  if (/^(https?:)?\/\//i.test(assetBaseUrl)) {
    return assetBaseUrl.replace(/\/+$/g, "");
  }
  return assetBaseUrl.replace(/\/+$/g, "");
}

export function useAssetManifest(assetBaseUrl?: string): ManifestLoadState {
  const [state, setState] = useState<ManifestLoadState>({
    assets: [],
    version: null,
    loading: false,
    error: null,
  });

  const manifestUrl = useMemo(() => {
    const normalizedBase = normalizeBaseUrl(assetBaseUrl);
    if (!normalizedBase) {
      return undefined;
    }
    return `${normalizedBase}/manifest.json`;
  }, [assetBaseUrl]);

  useEffect(() => {
    if (!manifestUrl) {
      setState({ assets: [], version: null, loading: false, error: null });
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    setState((current) => ({ ...current, loading: true, error: null }));

    fetch(manifestUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to fetch manifest (${response.status})`);
        }
        const data = (await response.json()) as BundleManifest;
        if (!cancelled) {
          setState({
            assets: Array.isArray(data.assets) ? data.assets : [],
            version: typeof data.version === "number" ? data.version : null,
            loading: false,
            error: null,
          });
        }
      })
      .catch((error) => {
        if (cancelled || error.name === "AbortError") {
          return;
        }
        setState({ assets: [], version: null, loading: false, error: error instanceof Error ? error.message : String(error) });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [manifestUrl]);

  return state;
}
