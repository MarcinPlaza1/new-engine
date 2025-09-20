# Plan wdrozeniowy i roadmapa

## Status snapshot (wrzesien 2025)
- Etap 0 (Validation & Foundations) - DONE: POC edytora, runtime, silnika, API, asset pipeline oraz integracja simulation-service w trybie headless.
- Etap 1 (MVP Creator + Singleplayer) - IN PROGRESS: brak migracji danych, brak docelowego storage publikacji oraz brak produkcyjnego stacku obserwowalnosci.
- Kluczowe artefakty dostarczone: WebGPU engine, edytor z publikacja i testami headless, runtime manifest loader, publishing API (buildy + symulacje), asset-pipeline CLI.
- Luki: brak docelowego storage (S3/Blob) oraz brak docelowego stacku telemetry/alertingu (Prometheus/Grafana).
### Najblizsze 2 tygodnie (oczekiwany wynik)
1. Podlaczyc Prometheus/Grafana do `/metrics` i ustalic alerty -> wynik: obserwowalnosc publikacji i symulacji w dashboardach.
2. Zaprojektowac retencje/cleanup lokalnego storage (buildy + symulacje) i odpalac `npm run cleanup:storage` cyklicznie -> wynik: kontrola zajetosci dysku przed migracja na S3/Blob.
3. Rozszerzyc UI/CI o diff snapshotow/logow symulacji -> wynik: szybsza diagnostyka regresji bez manualnego przegladu plikow.


## 1. Zalozenia startowe
- Zespól cross-funkcyjny (ok. 20-25 osób) z doswiadczeniem w WebGL/WebGPU, backendach realtime, bezpieczenstwie UGC.
- Horyzont planowania: 18 miesiecy do GA, podzielony na etapy kwartalne.
- Priorytet: najszybsze dostarczenie wartosci dla twórców (MVP edytora + publikacja singleplayer), nastepnie multiplayer i monetyzacja.

## 2. Strumienie prac (workstreams)
1. **Core Engine & Runtime**: rendering, fizyka, API logiki, sandbox.
2. **Editor Experience**: UI edytora, system komponentów, asset manager, visual scripting.
3. **Creator Services**: pipeline publikacji, asset storage, wersjonowanie, testy.
4. **Player Experience**: portal, launcher webowy, runtime klienta, spolecznosc.
5. **Backend Services**: auth, katalog, matchmaking, ekonomia, analytics.
6. **Platform & DevOps**: CI/CD, infrastruktura cloud, observability, security.
7. **Trust & Safety**: moderacja, compliance, monitoring naduzyc.

## 3. Etapy rozwoju
### Etap 0 (0-3 mies.) - Validation & Foundations
- Warsztaty produktowe, definicja MVP, design system.
- Dowód koncepcji silnika renderujacego (WebGL/WebGPU) z importem glTF.
- Pierwsza wersja backendu: auth, user profile, simple storage.
- Uruchomienie CI/CD, monitoring podstawowy.

### Etap 1 (3-6 mies.) - MVP Creator + Singleplayer Runtime
- Edytor scen 3D z hierarchia, transformacjami, materialami PBR.
- Visual scripting w podstawowej wersji (event-driven, bez petli). Debugger.
- Pipeline build: bundling assetów, hosting CDN, publikacja prototypowego "Experience".
- Portal gracza z katalogiem, odpalaniem gry w iframe/SPA.
- Telemetria podstawowa (metryki uzycia, bledy).
- Testy smoke (headless) i manual QA.

### Etap 2 (6-9 mies.) - Multiplayer Alpha + Ekonomia
- Realtime networking (WebRTC data channel), prosta synchronizacja stanu.
- Matchmaking podstawowy (public/private rooms).
- System kontentu wspóldzielonego (prefaby, asset store w wersji alpha).
- Monetizacja wstepna: waluta soft, granty dla twórców, brak realnych platnosci.
- Moderacja manualna, raportowanie, narzedzia administracyjne.
- Load testy i autoskalowanie podstawowe.

### Etap 3 (9-12 mies.) - Beta publiczna
- Marketplace z platnosciami (integracja Stripe/Adyen), prowizje, rozliczenia.
- Rozbudowany visual scripting (stan, funkcje, biblioteka pluginów).
- Zaawansowany pipeline assetów (LOD, streaming, konwersja animacji).
- Moderacja pólautomatyczna (ML + manual), audyt logów.
- Wersja mobilna PWA/Hybrid, optymalizacja WebGPU.
- Analytics rozbudowane (dashboard twórców, retention, monetization).

### Etap 4 (12-18 mies.) - GA & Skalowanie
- Pelne live ops (eventy, promo, A/B testing).
- Ekonomia zaawansowana (waluta premium, subskrypcje, revenue share).
- Community features (gildie, achievements, UGC review flows).
- Otwarte API i SDK dla partnerów, integracje z VR/AR.
- Hardened security (penetration tests, bug bounty), certyfikacje compliance.
- SLO/SLA monitoring, on-call, chaos engineering.

## 4. Kluczowe kamienie milowe
- M1 (3 mies.): POC silnika + projekt edytora zatwierdzony.
- M2 (6 mies.): Pierwsze gry singleplayer opublikowane przez wybranych twórców.
- M3 (9 mies.): Multiplayer alpha z 500 równoczesnymi uzytkownikami.
- M4 (12 mies.): Publiczna beta z marketplace i podstawowa monetyzacja.
- M5 (18 mies.): GA, 10k aktywnych twórców, 200k MAU graczy.

## 5. Miary sukcesu (KPIs)
- Liczba aktywnych twórców, czas spedzony w edytorze, liczba opublikowanych gier.
- Retention graczy (D1/D7), srednia latencja sesji, crash rate klienta.
- Przychody (GMV), udzial twórców, konwersja store.
- Czas reakcji na zgloszenia, jakosc moderacji.

## 6. Zespoly i kompetencje
- **Frontend/Editor (6-7 osób)**: Tech Lead, Senior WebGL dev, 3-4 fullstack FE, UX Designer.
- **Backend Services (7-8 osób)**: Tech Lead, specjalisci realtime, inz. danych, devops.
- **Platform/DevOps (3-4 osoby)**: SRE, DevOps, SecOps.
- **Product & Design (3-4 osoby)**: PM, Producer, UX Research, Product Designer.
- **Trust & Safety (2-3 osoby)**: Moderation lead, ML engineer, policy specialist.

## 7. Ryzyka i mitigacja
- Brak dojrzalosci WebGPU: fallback do WebGL2, testy kompatybilnosci.
- Spadek wydajnosci edytora: profilowanie, worker threads, streaming assetów.
- Czas wdrozenia multiplayera: start R&D równolegle w Etapie 1.
- Moderacja skali: inwestycja w tooling i automatyzacje wczesniej.

## 8. Nastepne kroki (0-4 tygodnie)
1. Warsztat discovery z interesariuszami + definicja szczególowych wymagan funkcjonalnych.
2. Proof-of-concept edytora (import + transformacja modeli, rendering, UI prototypowe).
3. Wybór stosu technologicznego (JS framework, silnik 3D, cloud).
4. Zbudowanie scaffoldu repozytoriów (monorepo Nx/Turborepo lub polyrepo) + podstawowy CI.
5. Rekrutacja kluczowych ról (Tech Leads, PM, UX).
