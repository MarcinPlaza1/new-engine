# Warsztat discovery i wymagania MVP – platforma UGC 3D (web)

## 1. Interesariusze i przygotowanie
### Kluczowi interesariusze
- **Product Leadership**: VP Product / Product Director, Product Manager odpowiedzialny za UGC 3D.
- **Technologia**: CTO / Head of Engineering, Tech Leads (Frontend/Editor, Backend Services, Platform/DevOps, Trust & Safety).
- **Twórcy (Creator Community)**: przedstawiciele docelowych twórców (np. indie devowie, projektanci doswiadczen spolecznosciowych, eksperci Roblox/Core).
- **Gracze**: badacz UX + przedstawiciele spolecznosci graczy (casual, core, mobile-first).
- **Monetyzacja i biznes**: Head of Monetization, Partner Finance/Legal (compliance platnosci, IP).
- **Trust & Safety / Moderacja**: policy lead, lead ds. moderacji, specjalista ds. bezpieczenstwa.
- **Operacje i wsparcie**: Customer Support lead, Community Managers, Live Ops.
- **Marketing/Partnerships**: Growth lead, BD (api partnerskie, marki).

### Cele warsztatu discovery
1. Potwierdzic wizje MVP oraz granice scope na pierwsze 6 miesiecy rozwoju.
2. Okreslic kluczowe persony, ich journey oraz problemy do rozwiazania.
3. Zweryfikowac priorytety funkcjonalne vs. zasoby (czas, zespól, tech debt).
4. Zidentyfikowac ryzyka i zalozenia krytyczne wymagajace walidacji.

### Przygotowanie i materialy wejsciowe
- **Przeglad rynku**: benchmark gier UGC (Roblox, Fortnite Creative, Core, PlayCanvas, Crayta) i analize SWOT.
- **Artefakty produktowe**: dokument `docs/architecture.md`, roadmapa wysokopoziomowa (`docs/roadmap.md`), wyniki badan uzytkowników (jesli istnieja), backlog wstepnych pomyslów.
- **Dane techniczne**: prototypy renderingu (POC), wymagania niefunkcjonalne, ograniczenia infrastruktury.
- **Materialy operacyjne**: polityki moderacji, wymogi prawne, zalozenia finansowe.

### Metody pracy i format
- Warsztat 2-dniowy (2 × 6 h) online/hybrydowo, maks. 12 uczestników + facylitator + notetaker.
- Techniki: persona canvas, journey mapping, lightning talks, vote dotting, MoSCoW/WSJF, impact mapping, risk mapping.
- Narzedzia kolaboracyjne: Miro/FigJam (whiteboard), Notion/Confluence (notatki), Jira/Azure DevOps (spis zadan), Slack/Teams (komunikacja).

## 2. Agenda warsztatu i kluczowe pytania
### Dzien 0 – przygotowanie (asynchroniczne)
- Onboarding uczestników, rozeslanie materialów, ankieta pre-work (oczekiwania, top 3 problemy).
- Ustalenie definicji sukcesu warsztatu, logistyka, narzedzia.

### Dzien 1 – Uzytkownik i produkt
1. **Kick-off (30 min)**: cele warsztatu, zakres, definicja MVP.
2. **Perspektywa rynku (45 min)**: lightning talks (Product, Tech, Business) – sygnaly, trendy, ograniczenia.
3. **Persony i scenariusze (90 min)**:
   - Creator journey: onboarding -> budowa -> publikacja -> analiza.
   - Player journey: odkrycie -> wejscie do gry -> retencja.
   - Moderator/Admin journey: review -> sankcje -> raporty.
   - Kluczowe pytania: „Jaka wartosc musi dawac MVP, aby twórca nie wrócil do konkurencji?”
4. **Mapa problemów i okazji (60 min)**: grupowanie pain points, value gaps (affinity mapping).
5. **Idealny dzien w zyciu twórcy/gracza (45 min)**: storyboards, highlight moments.
6. **Priorytety produktowe (30 min)**: glosowanie na top 5 problemów do rozwiazania w MVP.

### Dzien 2 – System, technologia, priorytety
1. **Recap i cele dnia (15 min)**.
2. **Mapa funkcji vs. technologii (90 min)**:
   - Segmentacja funkcji: Editor, Runtime, Creator Services, Player Portal, Platform Ops.
   - Kluczowe pytania: „Jakie integracje musza byc gotowe na start?”, „Jakie moduly moga byc stubbed?”
3. **Przeplywy end-to-end (60 min)**: whiteboard flow „Create -> Publish -> Play -> Iterate”.
4. **Priorytetyzacja MVP (90 min)**:
   - MoSCoW per obszar, ocena wartosci vs. wysilek.
   - Definicja scope „Must-have” na pierwsze release (6 miesiecy).
5. **Ryzyka i assumptawy (45 min)**: tabela ryzyk (probability, impact, mitigation), plan eksperymentów.
6. **Plan nastepnych kroków (30 min)**: ownerzy, terminy, backlog discovery tasks.

### Artefakty wyjsciowe po warsztacie
- Konsolidacja notatek (Miro -> Confluence/Notion) + nagrania sesji.
- Priorytetyzowany backlog epik i funkcji MVP.
- Lista otwartych pytan/zalozen do walidacji (RACI + due dates).
- Aktualizacja roadmapy (ksiazki kamienie milowe, zaleznosci).

### Kluczowe wnioski (synteza po warsztacie)
- Potwierdzono, ze MVP skupia sie na edytorze scen + publikacji singleplayer oraz podstawowym katalogu gier.
- MVP musi uwzgledniac wizualny scripting w wersji „event-driven” i pipeline publikacji z automatyczna walidacja assetów.
- Priorytetem jest niski czas do pierwszego sukcesu twórcy (guidowane tutoriale, template'y, starter assets).
- Krytyczne ryzyka: wydajnosc WebGL/WebGPU w przegladarkach mobilnych, bezpieczenstwo sandboxa dla skryptów, czas publikacji (build pipeline < 3 min).

## 3. Wymagania funkcjonalne MVP (6-miesieczny horyzont)
Wymagania pogrupowane sa wedlug strumieni produktowych, oznaczone priorytetem MoSCoW.

### 3.1 Twórcy – Edytor i pipeline tworzenia
- **Must**: Webowy edytor 3D (React + WebGL2/WebGPU fallback) z hierarchia scen, transformacjami, inspector komponentów, mozliwosc importu glTF/FBX (do 50 MB) i podstawowa edycja materialów PBR.
- **Must**: Visual scripting w modelu event-action, z blokami: Input, Movement, Trigger, UI, Logic (warunki, liczniki), mozliwosc testów w podgladzie „Play mode”.
- **Must**: Asset Manager z folderami projektu, wersjonowaniem podstawowym, wsparciem drag & drop uploadu (tekstury PNG/JPG, modele glTF, dzwieki WAV/MP3).
- **Must**: Guidowane doswiadczenie pierwszego projektu (tutorial, starter template, checklist, quick tips).
- **Must**: System prefabów/komponentów, mozliwosc zapisu i ponownego uzycia obiektów.
- **Should**: Node-based edytor materialów z kilkoma gotowymi shaderami + edycja parametrów PBR.
- **Should**: Timeline animacji (odtwarzanie, keyframes) dla obiektów.
- **Could**: Integracja z biblioteka assetów marketplace (public domain / template pack) z mozliwoscia „Add to project”.
- **Won't (MVP)**: Pelna edycja terrain/voxel, edytor dzwieku, pluginowy system rozszerzen.

### 3.2 Pipeline publikacji i zarzadzanie doswiadczeniami
- **Must**: Walidacja projektu przed publikacja (sprawdzenie brakujacych assetów, limitów, dependency graph).
- **Must**: Build Service (cloud) generujacy bundle (assets + logika) z target time < 3 min, wsparcie staging/public.
- **Must**: Podglad buildów (historia wydan, mozliwosc rollbacku do poprzedniego builda).
- **Must**: Ustawienia projektu (tytul, opis, tagi, thumbnail, orientacja: desktop/mobile, visibility: prywatne/public).
- **Should**: Automatyczne generowanie miniatury/sceny promocyjnej (snapshot w edytorze).
- **Could**: CI hook do automatycznych testów headless (smoke) przed publikacja.

### 3.3 Gracze – Portal i runtime
- **Must**: Webowy katalog gier (SPA) z filtrowaniem (kategorie, tagi, trending, nowe), profil autora.
- **Must**: Strona gry z embed runtime (iframe/SPA) wspierajaca sterowanie klawiatura/mysz + gamepad.
- **Must**: System kont uzytkownika (auth, profile, avatar podstawowy), logowanie spolecznosciowe (Google/Apple) – fallback email.
- **Must**: Telemetria runtime (crash, FPS, latencja) przesylana do backendu.
- **Should**: Lista ulubionych / follow twórców, historia ostatnich gier.
- **Should**: Podstawowe powiadomienia in-app (update gry, zaproszenie).
- **Won't (MVP)**: Pelny multiplayer na start (zaplanowany na etap 2), mobilna aplikacja natywna.

### 3.4 Moderacja i Trust & Safety
- **Must**: Moderation dashboard (lista zgloszen, statusy, akcje: hide, suspend), workflow 1-step review.
- **Must**: Raportowanie tresci przez graczy (w grze i w katalogu) z kategoriami + screenshot/log.
- **Must**: Uprawnienia ról (Creator, Player, Moderator, Admin) z ACL per projekt.
- **Must**: Log audytowy dzialan moderatorów i publikacji (immutable store).
- **Should**: Slownik filtrujacy tresci (chat, nazwy gier) – bazowy.
- **Could**: Integracja z zewnetrznym narzedziem ml content moderation (API stub, manual fallback).

### 3.5 Platforma i operacje
- **Must**: Panel developerów (portal) z metrykami gry (sesje dzienne, retencja D1, crash rate), status buildów.
- **Must**: System powiadomien e-mail (publish success/failure, raporty tygodniowe).
- **Must**: Monitoring infrastruktury (Prometheus/Grafana) + alerting (Slack/Teams) dla runtime.
- **Must**: CI/CD pipeline (GitHub Actions/GitLab) – build FE/BE, testy jednostkowe, deploy do staging/production.
- **Should**: Feature flag service (LaunchDarkly/Flagsmith) dla rolloutów.
- **Should**: Dokumentacja API i SDK w portalu (OpenAPI/GraphQL schema, podstawowe tutoriale).

### 3.6 Wymagania niefunkcjonalne MVP (kluczowe)
- **Wydajnosc**: 30 FPS w edytorze dla sceny 500k trójkatów na sprzecie klasy mid-range (laptop z GPU integr.).
- **Skalowalnosc**: Hosting min. 5k równoczesnych sesji singleplayer, build queue <= 10 równoleglych projektów.
- **Bezpieczenstwo**: Sandboxing skryptów (Web Workers + SES), CORS/CSRF zabezpieczenia, SOC2-lite controls.
- **Dostepnosc**: 99.5% uptime portalu, RPO 1h, RTO 4h.
- **Zgodnosc**: GDPR ready (Data Processing Agreement, zgody, usuwanie kont), COPPA gating (<13).

## 4. Priorytety, otwarte tematy i nastepne kroki
- **Top 5 inicjatyw MVP**: (1) Edytor scen + visual scripting v1, (2) Build pipeline + hosting, (3) Portal gier + runtime singleplayer, (4) Creator onboarding & templates, (5) Moderacja podstawowa.
- **Otwarte pytania**:
  1. Czy marketplace assetów powinien byc czescia MVP czy wersji alpha? ? decyzja po badaniach twórców.
  2. Jakie sa minimalne wymagania dla monetizacji? ? czy w MVP wprowadzac soft currency bez platnosci realnych.
  3. Jakie targety sprzetowe mobilne sa krytyczne? ? potrzebna analiza telemetryczna po POC.
- **Nastepne kroki (0-4 tyg.)**:
  1. Uzupelnic backlog epik w narzedziu (np. Jira) z ownerami i estymacjami (PM + Tech Leads).
  2. Zaplanowac eksperymenty techniczne: wydajnosc WebGL/WebGPU mobile, sandboxing TS -> WASM.
  3. Przygotowac plan badan uzytkowników (usability testy edytora, testy onboarding).
  4. Zweryfikowac wymagania compliance z dzialem prawnym (GDPR, COPPA, platnosci).
