# UGC Platform POC - WebGPU editor, runtime i backend

## Status POC (wrzesien 2025)

### Dostarczone
- Monorepo npm workspaces z aplikacjami `apps/editor`, `apps/runtime`, `apps/api` oraz pakietami silnika i UI; repo uruchamialne po `npm install`.
- Webowy edytor z WebGPU viewportem, stanem Zustand i przyciskiem `Publish` uderzajacym w backend NestJS; bledy assetow raportowane bezposrednio w UI.
- Kora Engine (WebGPU, pakiet `@ugc/engine`) z pipeline renderowania, logika playback i przetwarzanie sceny; runtime singleplayer pobiera manifest URL i ustawia asset base.
- Backend NestJS (`apps/api`) z modulami Accounts/Catalog/Publishing oraz storage w Redis + file system; build queue symuluje etapy i zwraca linki do manifestu.
- Workflow GitHub Actions `Publish Experience` automatyzuje `asset-pipeline publish` po pushu na `main` (artefakty trafiaja do lokalnego storage).
- Endpoint `/api/webhooks/simulation` pozwala rejestrowac pushowe powiadomienia o statusie symulacji (CI/Run Tests).
- `/metrics` (Prometheus) udostepnia liczniki buildow i symulacji do scrapowania przez Prometheus/Grafana.
- CLI `services/asset-pipeline` konwertuje assety, tworzy manifest i wywoluje API; `services/simulation` zintegrowane z Publishing API (POST/GET `/simulations`) i obsluguje statusy headless runtime; logi, metryki i snapshoty zapisywane sa w storage (`/static/simulations/...`).

### W toku
- Integracja z Prometheus/Grafana (eksport `/metrics` gotowy; brak scrapera i dashboardow).
- Zarzadzanie lokalnym storage (retencja/cleanup) z wykorzystaniem `npm run cleanup:storage` (retencja domyslnie 7 dni); migracja na docelowy backend (S3/Blob) pozostaje w backlogu.
- Konfiguracja webhookow symulacji po stronie edytora/CI (retry, autoryzacja) pozostaje do wdrozenia.

### Najblizsze kroki i oczekiwany wynik
1. Podlaczyc Prometheus/Grafana i zautomatyzowac scrapowanie `/metrics` -> wynik: dashboardy i alerty dla krytycznych sciezek.
2. Dodac retencje/cleanup lokalnego storage symulacji i buildow -> wynik: katalog `/static` nie rozrasta sie bez kontroli.
3. Rozszerzyc UI Run Tests o porownanie snapshotow/logow (diff) -> wynik: tworca szybciej diagnozuje regresje bez opuszczania edytora.

## 1. Struktura monorepo
```
apps/
  editor/        # React + WebGPU edytor scen i skryptow
  runtime/       # Klient runtime singleplayer (React + WebGPU)
  api/           # Backend NestJS: konta, katalog, publikacja
packages/
  engine/        # Autorski silnik WebGPU + sceny, materialy
  state/         # Zustand store i modele scen
  ui/            # Wspolne komponenty UI
  types/         # Deklaracje typow (sceny, WebGPU, skrypty)
  wasm/          # Rust (wasm-bindgen) - pluginy runtime
services/
  simulation/    # Rust (axum) - usluga headless runtime/sim
  asset-pipeline/# Rust CLI - konwersja assetow, manifest
scripts/
  publish-starter.ts # Przyklad publikacji sceny do manifestu
  cleanup-storage.js # Retencja lokalnego storage (domyslnie 7 dni)
infra/
  docker-compose.yml + dockerfiles (api, runtime)
```

## 2. Webowy edytor (apps/editor)
**Status:** Dostarczony POC (UI, WebGPU viewport, publikacja scen do backendu + przycisk `Run Tests`).
- React + Vite + TypeScript.
- Kora Engine (`@ugc/engine`) renderuje WebGPU (bez Babylon/Three).
- Widoki: outline sceny, inspector transformacji, edytor skryptow (Monaco), viewport 3D.
- Store (`@ugc/state`) dostarcza scene startowa i zarzadza wyborem obiektow.
- Przyciski "Play" steruja wykonywaniem skryptow, "Run Tests" kolejkue symulacje headless, "Publish" uderza w API publikacji.
- UI pokazuje status symulacji wraz z linkami do logow/metryk/snapshotow oraz skr�tem metryk.

**Uruchomienie (lokalnie):**
1. `npm install` (workspace).
2. `npm run dev:editor`.
3. Otworz `http://localhost:5173` w przegladarce z obsluga WebGPU (Chrome Canary/Edge z flagami).

## 3. Kora Engine — autorski silnik WebGPU (`packages/engine`)
**Status:** Dostarczony POC (rendering WebGPU, prymitywy, skrypty, kontrola playback).
- Klasa `Engine` zarzadza device, pipeline i petla renderujaca.
- `Scene` generuje bufory GPU na podstawie descriptorow scen, kompiluje skrypty JS i aktualizuje uniformy.
- Shader `basic.wgsl` implementuje proste oswietlenie kierunkowe.
- Wsparcie dla prostych prymitywow (`cube`, `plane`) oraz skryptow z `onUpdate` (kompilacja `Function`).
- API `setPlaybackActive` pozwala pauzowac/uruchamiac logike (powiazane z przyciskiem Play).

## 4. Runtime singleplayer (apps/runtime)
**Status:** Dostarczony POC (loader manifestu HTTP + fallback scena startowa).
- Oddzielna aplikacja React, ktora renderuje scene (manifest startera) poprzez `RuntimeCanvas`.
- Przeznaczony do osadzania w katalogu gier (iframe/PWA).

## 5. Backend POC (apps/api)
**Status:** Dostarczony POC (NestJS + Redis, symulowana kolejka buildow i storage plikow).
- NestJS (`AccountsModule`, `CatalogModule`, `PublishingModule`).
- Persistencja: PostgreSQL przechowuje konta i katalog, Redis utrzymuje statusy buildow.
- Seed: konto tw�rcy i starter experience zakladane przy starcie aplikacji.
- `POST /api/publishing/experiences` - symulowana kolejka buildow (setTimeout -> completed, zapis w katalogu).
- `GET /api/catalog/experiences` - lista opublikowanych buildow (uzywana przez katalog/runtime).
- `/api/webhooks/simulation` - rejestracja webhookow pushowych dla statusu symulacji.
- `/api/metrics` - metryki Prometheus (liczniki buildow/symulacji, sumy czasow/tickow).

## 6. Mikroserwisy Rust
**Status:** Asset pipeline gotowe; simulation-service spiete z Publishing API, zapisuje logi/metryki/snapshoty w storage (polling bez webhookow).
- `services/simulation`: axum + tokio, endpoint `/simulations` uruchamia pseudo sesje headless, generuje logi/metryki/snapshot (persistowane w storage).
- `services/asset-pipeline`: CLI `asset-pipeline convert` / `asset-pipeline manifest` (kopiuje pliki, generuje manifest JSON).
- `packages/wasm`: modul wasm-bindgen z przykladowa funkcja `perlin_noise` do dalszego uzycia w shaderach/logice.

## 7. Pipeline publikacji (singleplayer)
**Status:** Sciezka publish zautomatyzowana (CI GitHub Actions -> asset-pipeline -> API -> manifest); storage nadal lokalny, brak integracji z S3.
1. Tworca w edytorze klika `Publish`; scena jest serializowana (docelowo HEADLESS build) i wysylana na API.
2. `PublishingService` tworzy job, symuluje build, generuje `manifestUrl`/`logUrl` i aktualizuje katalog.
   - Workflow CI wykonuje smoke test symulacji (`Run simulation smoke test`) weryfikujacy linki `logsUrl`/`metricsUrl`/`snapshotUrl`.
3. CLI `asset-pipeline` pozwala lokalnie przygotowac bundle (kopiowanie -> manifest `bundleManifest`).
4. Runtime moze pobrac `manifest.json` i zaladowac `scene.json` - w POC scena jest wbudowana (starter), kolejne kroki: fetch + deserializacja do descriptorow.

## 8. Konfiguracja i hosting
**Status:** Dostepne docker-compose oraz dockerfiles do lokalnego POC; docelowa chmura pozostaje planem.
- `infra/docker-compose.yml` - uslugi: API (Nest), runtime (Vite), Postgres, Redis.
- Dockerfile (api/runtime) konfigurowane pod workspace (wymagaja `npm install` - offline fallback `|| true`).
- Docelowa infrastruktura (z roadmapy): EKS + CloudFront + RDS + Redis (placeholdery w tym POC).

## 9. Stan i dalsze kroki POC
- **Engine + Editor**: Stan - interaktywny edytor z WebGPU viewportem i Run Tests pokazujacym logi/metryki; nastepny krok - dodac podsumowania/porownania snapshotow w UI; wynik - tworca szybciej diagnozuje regresje bez opuszczania edytora.
- **Runtime**: Stan - laduje manifest z URL i fallback scene; nastepny krok - zebrac logi i metryki z runtime; wynik - manifesty z pipeline beda eksponowac bledy i metryki.
- **Publishing API**: Stan - build i symulacje zapisuje manifesty oraz logi/metryki do storage; nastepny krok - przeniesc storage na docelowy backend (S3/Blob) i dodac retencje; wynik - CI/runtime korzystaja z tego samego zrodla danych.
- **Asset pipeline CLI**: Stan - konwertuje assety i publikuje bundle, workflow CI uruchamia `publish`; nastepny krok - wpiac docelowy storage oraz wersjonowanie artefaktow; wynik - merge automatycznie publikuje assets dla runtime.
- **Simulation-service**: Stan - API + polling z logami/metrykami i snapshotami w storage (`/static/simulations/...`); nastepny krok - strumieniowanie logow (SSE/WebSocket) i retry strategia; wynik - CI i edytor otrzymuja podglad w czasie rzeczywistym.
- **Observability**: Stan - `/metrics` (Prometheus) eksponuje liczniki buildow i symulacji; nastepny krok - podlaczyc Prometheus/Grafana i zdefiniowac alerty; wynik - monitoring publikacji i symulacji z alertami.

## 10. Integracja z usluga `simulation-service`
**Status:** Integracja POC gotowa (API + edytor korzystaja z `simulation-service`; logi, metryki i snapshoty trafiaja do storage i sa linkowane w UI/CI).

### Cel i rola uslugi
- `simulation-service` uruchamia headless runtime (Rust + axum) z ta sama implementacja co `apps/runtime`, ale bez UI.
- Sluzy do walidacji skryptow, basic smoke testow scen i generowania logow/metric, ktore trafiaja do pipeline'u publikacji.
- Daje mozliwosc wstawienia testow regresyjnych do CI (np. GitHub Actions) bez otwierania przegladarki.

### Przeplyw integracji (POC)
1. Edytor (przycisk `Run Tests` lub krok przed `Publish`) wysyla `sceneDescriptor` i paczke skryptow do API (`POST /api/publishing/simulations`).
2. API buforuje dane w storage (np. S3 lub lokalny katalog) i tworzy zlecenie w kolejce (Redis Streams / in-memory).
3. Worker `simulation-service` pobiera zlecenie, uruchamia silnik headless (`services/simulation`), wykonuje scenariusz (tick loop) i zapisuje logi, metryki oraz snapshot stanu w storage (eksponowane pod `/static/simulations/...`).
4. API udostepnia status oraz linki (`logsUrl`, `metricsUrl`, `snapshotUrl`) przez `GET /api/publishing/simulations/:id` (webhook `POST /api/webhooks/simulation` wysylany do zarejestrowanych subskrypcji).

### Kontrakt API (szkic)
- `POST /api/publishing/simulations`: `{ sceneDescriptor, scripts[], entrySceneId, options{ ticks, timeoutMs } }` => `202 Accepted` + `simulationId`.
- `GET /api/publishing/simulations/:id`: zwraca `status` (`pending|running|passed|failed`), `logsUrl`, `metrics`, `metricsUrl` oraz `snapshotUrl`.
- `POST /api/webhooks/simulation`: `{ url, events?, once?, expiresInSec? }` => `201 Created` + `webhookId` (domyslnie powiadomienia dla `passed|failed`).
- `DELETE /api/webhooks/simulation/:id`: usuwa subskrypcje.

### Wyniki, logi i obserwowalnosc
- Logi symulacji oraz metryki zapisywane sa w `/static/simulations/<experience>/<simulation>` (pliki `simulation.log`, `metrics.json`, `snapshot.json`) i linkowane w API/UI/CI.
- Metryki (np. sredni tick ms, czas calkowity, liczba tickow) zwracane sa bezposrednio w `GET /api/publishing/simulations/:id` razem z linkiem do pliku.
- Snapshot stanu (JSON) mozna pobierac z `snapshotUrl` i porownywac wyniki regresji.

### Wymagania techniczne
- Konteneryzacja: dockerfile dla `simulation-service` z headless WebGPU (np. w oparciu o Rust + winit/headless rendering).
- Izolacja: kazda symulacja odpalana w oddzielnym procesie/workerze (Command + limit zasobow) aby uniknac kolizji skryptow.
- Testy: zestaw scen testowych + harness TypeScript (np. `npm run test:simulation`) odpalajacy REST API i walidujacy wynik.
