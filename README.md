# KAZAKOV CURRENCY CAPLETIZER

## Самый простой запуск Windows

**Распакуй ZIP → дважды нажми `START_SITE.bat` → сайт откроется сам.**

Если Python уже установлен, больше ничего делать не нужно. `START_SITE.bat` сам установит зависимости и запустит сайт.

Подробная инструкция ниже.


Premium dark/neon-purple one-page currency converter for localhost.

## What is included

- Fiat → Fiat
- Fiat → Crypto
- Crypto → Fiat
- Crypto → Crypto
- Searchable asset picker
- Currency flags and crypto logos
- Swap button
- Responsive layout
- Live conversion endpoint
- Flask backend
- No database required

## Data

Fiat reference rates are pulled from Frankfurter API.

Crypto search/prices use CoinGecko. Current CoinGecko API access may require a Demo API key, so add it to `.env`:

```env
COINGECKO_API_KEY=your_key_here
```

The app is intentionally structured so the API provider can be replaced later without rebuilding the UI.

## Run locally

1. Install Python 3.10+.
2. Open this folder in a terminal.
3. Create a virtual environment:

```bash
python -m venv .venv
```

Windows:

```bash
.venv\Scripts\activate
```

macOS/Linux:

```bash
source .venv/bin/activate
```

4. Install dependencies:

```bash
pip install -r requirements.txt
```

5. Copy `.env.example` to `.env` and add your CoinGecko key if required.
6. Start:

```bash
python app.py
```

7. Open:

http://127.0.0.1:5000

## Project structure

```text
kazakov_currency_capletizer/
├── app.py
├── requirements.txt
├── .env.example
├── README.md
├── templates/
│   └── index.html
└── static/
    ├── styles.css
    └── app.js
```
