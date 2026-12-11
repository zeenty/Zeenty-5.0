# REMIX LAB – Panel dystrybucji

## Uruchomienie

```bash
cd remixlab
node server.js
```

Otwórz w przeglądarce: **http://localhost:3847**

## Pierwsze konto = Administrator

1. Wejdź na stronę → **Zarejestruj się**
2. Login np. `27.dollydamnnn`, hasło własne
3. Podpisz umowę (admin aktywuje od razu)
4. W menu masz **Zatwierdzenia**

## Drugie konto (członek teamu)

1. Inna przeglądarka / incognito / inny komputer
2. Rejestracja → podpis umowy → status **Oczekuje**
3. Admin w **Zatwierdzenia** → Akceptuj umowę
4. Członek wysyła wydanie → **Wyślij do zatwierdzenia**
5. Admin akceptuje / odrzuca

## Wymagania

- Node.js 18+
- Zero zewnętrznych zależności (czysty Node)

## Bezpieczeństwo

- Hasła hashowane (scrypt)
- Sesje tokenowe po stronie serwera
- Tylko admin widzi kolejkę zatwierdzeń
- Dane w `data/db.json`
