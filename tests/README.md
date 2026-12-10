# Tests

## 1. Browser test page (no Node needed)

`tests/api-mock.html` imports `js/api.js` in mock mode and checks that every
answer has the shape from CONTRACT §6. It also checks the server-side mock
fixtures in `netlify/functions/lib/mock-fixtures.mjs`.

```
cd semester-wrapped
python -m http.server 8000
```

Open http://localhost:8000/tests/api-mock.html and wait about 4 seconds (the mock
waits 1.2 s per call on purpose). The tab title starts with **PASS** or **FAIL**,
and each check is listed in green or red. Yellow WARN lines mean a data file
from Agent 8 is missing, so api.js is using its built-in fallback.

Serve from the project root: the page loads `../js/api.js` and `../data/*.json`.
Opening the file directly (`file:`) does not work, because browsers block
ES modules on `file:` URLs.

## 2. Node tests (later, once Node 20+ is installed)

```
node --test tests/
```

`tests/functions.test.mjs` tests `lib/ai.mjs` in mock mode (no network, no
credits): the fixtures, `aiAvailable()`, and the JSON clean-up helper.
