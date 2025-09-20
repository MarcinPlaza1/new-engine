# UGC 3D Platform POC

Repozytorium zawiera prototypowa implementacje autorskiego silnika WebGPU — Kora Engine — oraz otoczenie narzedziowe (edytor, runtime, backend, pipeline assetow) zgodnie z dokumentami architektonicznymi.

- Dokumentacja architektury: `docs/architecture.md`
- Roadmapa: `docs/roadmap.md`
- Warsztat discovery: `docs/discovery-workshop.md`
- Podsumowanie POC i instrukcje uruchomienia: `docs/poc-overview.md`

## Szybki start
1. Zainstaluj zaleznosci (np. `npm install`) - monorepo wykorzystuje workspaces.
2. Uruchom edytor: `npm run dev:editor`.
3. Uruchom API: `npm run dev:api`.
4. (Opcjonalnie) runtime singleplayer: `npm run dev:runtime`.
5. (Opcjonalnie) usluga symulacji headless: `cargo run --bin simulation-service` w katalogu `services/simulation` (wymagane przez przycisk `Run Tests`).

## Struktura
Zobacz `docs/poc-overview.md` dla szczegolowego opisu modulow i nastepnych krokow.

## CI
- Workflow `.github/workflows/publish.yml` (`Publish Experience`) odpala asset-pipeline `publish` w CI, weryfikuje status buildu i uploaduje artefakty (manifest + logi).
- Endpoint `/api/webhooks/simulation` pozwala zarejestrowac webhooki statusowe (np. dla Run Tests/CI).
- `/metrics` (Prometheus) exposes build/simulation liczniki (do scrapowania przez Prometheus/Grafana).
- Logi symulacji, metryki i snapshoty zapisywane sa w `/static/simulations/<experience>/<simulation>` i sa linkowane w UI/CI.

## Maintenance
- `npm run cleanup:storage` � usuwa katalogi w `storage/builds` i `storage/simulations` starsze niz `STORAGE_RETENTION_DAYS` (domyslnie 7 dni).

