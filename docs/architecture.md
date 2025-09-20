# Architektura silnika UGC 3D (platforma webowa)

## Powiazane dokumenty
- `docs/block-system.md` - spec dual-layer block/micro systemu (dane, meshing, DoD).
- `docs/block-system-plan.md` - plan wdrozenia podzielony na fale i zadania zespolowe.


## 1. Wizja i cel
- Zapewnienie kompletnej platformy webowej, kt?ra pozwala tw?rcom projektowac, publikowac i monetyzowac gry 3D bez koniecznosci instalacji dodatkowego oprogramowania.
- Zintegrowane srodowisko: edytor 3D w przegladarce, runtime gier, spolecznosc, moderacja oraz infrastruktura do hostingu i skalowania tresci tworzonych przez uzytkownik?w.

## 2. Kluczowe persony i przypadki uzycia
- Tw?rca (Creator): projektuje swiaty, logike i zasoby, publikuje gry, sledzi statystyki.
- Gracz (Player): przeglada katalog, uruchamia gry w przegladarce lub na urzadzeniach mobilnych, bierze udzial w sesjach spolecznosciowych.
- Moderator/Administrator: zarzadza katalogiem, weryfikuje tresci, obsluguje zgloszenia.

### Najwazniejsze funkcje
1. Webowy edytor 3D z obsluga scen, animacji, material?w, fizyki i logiki (wizualny scripting + mozliwosc skrypt?w).
2. Silnik runtime uruchamiany w przegladarce (WebGL/WebGPU + WebAssembly) i w trybie headless na backendzie dla symulacji oraz test?w.
3. Pipeline publikacji: walidacja zasob?w, optymalizacja, build, hosting, CDN.
4. Multiplayer i interakcje spoleczne: matchmaking, lobby, chat, eventy, integracje live ops.
5. Marketplace/UGC Store: zarzadzanie zasobami, monetyzacja, ekonomia wewnetrzna.
6. Moderacja tresci oraz narzedzia compliance (raporty, filtrowanie, audyty).

## 3. Wymagania niefunkcjonalne
- Skalowalnosc do milion?w graczy i tysiecy aktywnych swiat?w.
- Latencja < 80 ms dla interakcji w czasie rzeczywistym (target: regionowe serwery edge + WebRTC).
- Bezpieczenstwo: sandboxing tresci UGC, izolacja proces?w, ochrona przed eksfiltracja danych.
- Wysoka dostepnosc (SLA 99.9% dla dostepu do katalogu gier, 99.5% dla sesji).
- Mozliwosc latwej integracji z zewnetrznymi dostawcami platnosci, logowania i analityki.

## 4. Przeglad architektury
```
[Klient webowy] --(HTTPS/WebRTC/WebSocket)--> [API Gateway/BFF] --(gRPC/REST)--> [Uslugi mikroserwisowe]
                                                      |
                                                      v
                                              [Infrastruktura danych]
                                                      |
                                                      v
                                              [CDN/Edge/Compute]
```

Warstwy:
1. **Warstwa prezentacji (Client Apps)**: aplikacja React/TypeScript, modul edytora 3D, runtime gier, portale spolecznosciowe.
2. **Warstwa uslug (Services)**: zestaw mikroserwis?w dla uzytkownik?w, katalogu, publikacji, runtime, ekonomii, analityki.
3. **Warstwa danych i infrastruktury**: magazyny danych, storage obiektowy, kolejki, systemy cache, infrastruktura Kubernetes.

## 5. Klient (frontend + runtime)
- **Framework**: React + TypeScript + Zustand/Redux na stan; WebAssembly + WebGPU/WebGL do renderingu (np. Babylon.js lub silnik autorski).
- **Modul edytora**: narzedzia do scen (hierarchia obiekt?w, gizmos), inspector komponent?w, edytor material?w (node-based), edytor animacji, timeline, asset manager, preview gry.
- **Logika gry**: wizualny scripting (np. bazowany na graph nodes) + API do skrypt?w TypeScript; sandboxowanie przez izolowane workery.
- **Runtime**: modul, kt?ry laduje bundlery gier (asset bundles + logic). Obsluga multiplayer (WebRTC DataChannel / WebSocket fallback) i synchronizacji stanu.
- **Profilowanie i debug**: narzedzia do log?w, profiler GPU/CPU, rejestr bled?w.

## 6. Backend i uslugi
### Orkiestracja API
- **API Gateway / BFF**: autoryzacja, limitowanie, routing do mikroserwis?w. GraphQL dla danych katalogowych + REST/gRPC dla operacji czasu rzeczywistego.

### Zarzadzanie uzytkownikami i bezpieczenstwo
- Auth Service: OAuth2, logowanie spolecznosciowe, MFA, zarzadzanie tokenami.
- Identity/Permissions: role (Creator, Player, Moderator), ACL dla projekt?w i zasob?w.
- Safety & Trust: filtrowanie czatu, wykrywanie naduzyc, audyt log?w.

### Pipeline tworzenia i publikacji
- Asset Service: upload, walidacja, konwersja (np. glTF -> format zoptymalizowany), generowanie LOD, baking tekstur.
- Build Service: kompilacja logiki (TS -> WASM/JS), bundling zasob?w, generowanie manifestu gry.
- Test Service: headless runtime (np. WebGL na serwerze via Node + headless Chromium) do smoke test?w i QA automatycznego.
- Storage: obiektowy (S3 kompatybilny) dla asset?w, CDN dla statycznych plik?w, wersjonowanie.

### Runtime uslug gry
- Session Orchestrator: zarzadzanie instancjami gier, autoskalowanie, przypisywanie uzytkownik?w do shard?w.
- Matchmaking: reguly dopasowan, ranking, prywatne lobby.
- State Sync Service: Pub/Sub (Redis Streams, NATS) do replikacji stanu, integracja z WebRTC SFU dla synchronizacji multimedi?w.
- Simulation Workers: uruchamianie logiki gry w trybie serwerowym (Node.js + WASM VM). Kazda gra w izolowanym kontenerze (gVisor/Firecracker).

### Ekonomia i UGC Store
- Catalog Service: wyszukiwanie, rekomendacje (ElasticSearch, vector search).
- Commerce Service: in-app purchases, subskrypcje, rozliczenia miedzy tw?rcami i platforma.
- Inventory/Entitlement Service: zarzadzanie zakupionymi przedmiotami, waluta.

### Spolecznosc i live ops
- Social Service: profile, znajomi, grupy, chat, notyfikacje push (Web Push/FCM).
- Events/LiveOps: harmonogram event?w, promocji, aktualizacji.
- Analytics: stream danych (Kafka), magazyn analityczny (BigQuery/Snowflake), dashboardy (Looker/Metabase).

## 7. Dane i przechowywanie
- Relacyjne: PostgreSQL (ACID dla uzytkownik?w, katalogu, transakcji).
- NoSQL/Dokumentowe: MongoDB/CosmosDB dla dynamicznych struktur poziom?w gier.
- Cache: Redis/KeyDB dla sesji, leaderboards.
- Object Storage: S3 kompatybilny (np. AWS S3, Cloudflare R2) na assety, bundlery.
- CDN: CloudFront/Fastly/Akamai do dystrybucji asset?w i build?w.
- Kolejki/streamy: Kafka/NATS/Google PubSub dla event?w i pipeline'?w analitycznych.

## 8. Skalowanie i infrastruktura
- Kubernetes (EKS/GKE/AKS) z podzialem na klastry: frontend API, pipeline build, runtime gier.
- Autoskalowanie poziome i pionowe per komponent (HPA, KEDA).
- Observability: Prometheus + Grafana, OpenTelemetry, ELK Stack dla log?w, Sentry dla bled?w klienta.
- IaC: Terraform + Helm (deploy) + GitOps (ArgoCD).
- Testing i CI/CD: GitHub Actions/GitLab CI, automatyczne testy jednostkowe, integracyjne, loadtesty (k6).
- Bezpieczenstwo: skanowanie obraz?w (Trivy), analiza kodu (CodeQL), WAF/Rate limiting, secret management (Vault).

## 9. Narzedzia developerskie
- SDK dla tw?rc?w: CLI do uploadu, API do integracji, biblioteki dla TypeScript/Unity (importer).
- Dokumentacja interaktywna (Storybook dla UI, API docs z OpenAPI/GraphQL).
- Playground do testowania logiki (sandbox w przegladarce + devtools).

## 10. Wyb?r technologii (rekomendacje)
- **Frontend**: React + TypeScript, Vite/Webpack, Babylon.js (z opcja p?zniejszego silnika autorskiego), Zustand dla stanu, Monaco Editor dla kodu, WebAssembly (Rust/AssemblyScript) dla krytycznych plugin?w.
- **Backend**: Node.js (NestJS) dla API, Rust lub Go dla uslug wysokiej wydajnosci (simulation, asset conversion).
- **Realtime**: Colyseus/Custom w Node.js + Redis/NATS, WebRTC SFU (Janus/mediasoup) dla audio/wideo.
- **Baza danych**: PostgreSQL, Redis, Elasticsearch, Kafka.
- **Infrastruktura**: AWS (EKS, S3, CloudFront, RDS, MSK) lub alternatywnie GCP/Azure przy zachowaniu neutralnosci projektowej.

## 11. Bezpieczenstwo i compliance
- Sandboxing skrypt?w tw?rc?w: izolacja w WebWorkerach, ograniczony API, statyczna analiza kodu przed publikacja.
- Moderacja tresci uzytkownik?w: pipeline ML (Vision/Language) + narzedzia manualne.
- Ochrona przed naduzyciami: rate limiting, detekcja cheat?w (telemetria, heurystyka), integracja z systemami anti-fraud.
- Zgodnosc z regulacjami: GDPR/CPRA (zgody, retention), COPPA (dla uzytkownik?w <13), PCI DSS (dla platnosci).

## 12. Sciezka rozwoju produktu (wysoki poziom)
1. MVP: edytor scen + publikacja singleplayer, podstawowe konto, hosting, katalog.
2. Wersja beta: multiplayer podstawowy, marketplace zasob?w, analityka, moderacja reczna.
3. Skalowanie: rozbudowa live ops, pelna ekonomia, automatyczna moderacja, eventy sezonowe.
4. Ekosystem: API partnerskie, integracje z VR/AR, natywne klienty (desktop/mobile) korzystajace z tych samych backend?w.

## 13. Ryzyka i dzialania zapobiegawcze
- **Zlozonosc frontendu**: modularna architektura pluginowa, micro-frontendy dla edytora i portalu.
- **Koszt infrastruktury**: autoskalowanie, LOD i streaming asset?w na zadanie, billing pay-per-use.
- **Bezpieczenstwo UGC**: sandboxing, audyty, dynamiczne polityki dostepu.
- **Utrzymanie multiplatformowosci**: wsp?lne API, testy E2E w wielu przegladarkach, fallback do WebGL jesli WebGPU niedostepne.
