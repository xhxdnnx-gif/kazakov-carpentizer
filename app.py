import os
import time
from threading import Lock
import requests
from flask import Flask, jsonify, render_template, request
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

FRANKFURTER = "https://api.frankfurter.dev/v2"
COINGECKO = "https://api.coingecko.com/api/v3"
CG_KEY = os.getenv("COINGECKO_API_KEY", "").strip()

session = requests.Session()
session.headers.update({"User-Agent": "Kazakov-Currency-Capletizer/2.0"})

# Server-side cache is important here: CoinGecko and other public APIs rate-limit
# repeated requests. We cache market data independently from the amount being converted.
_cache = {}
_cache_lock = Lock()
CACHE_DEFAULT = 120
CRYPTO_PRICE_TTL = 90
FIAT_RATE_TTL = 600
SEARCH_TTL = 600
POPULAR_TTL = 900

POPULAR_FIAT = [
    ("USD", "US Dollar", "$", "us"), ("EUR", "Euro", "€", "eu"),
    ("RUB", "Russian Ruble", "₽", "ru"), ("GBP", "British Pound", "£", "gb"),
    ("JPY", "Japanese Yen", "¥", "jp"), ("CNY", "Chinese Yuan", "¥", "cn"),
    ("CHF", "Swiss Franc", "Fr", "ch"), ("CAD", "Canadian Dollar", "$", "ca"),
    ("AUD", "Australian Dollar", "$", "au"), ("INR", "Indian Rupee", "₹", "in"),
    ("TRY", "Turkish Lira", "₺", "tr"), ("AED", "UAE Dirham", "د.إ", "ae"),
    ("KZT", "Kazakhstani Tenge", "₸", "kz"), ("PLN", "Polish Zloty", "zł", "pl"),
    ("SEK", "Swedish Krona", "kr", "se"), ("NOK", "Norwegian Krone", "kr", "no"),
    ("DKK", "Danish Krone", "kr", "dk"), ("CZK", "Czech Koruna", "Kč", "cz"),
    ("BRL", "Brazilian Real", "R$", "br"), ("KRW", "South Korean Won", "₩", "kr"),
]

FIAT_RU = {
    "USD":"Доллар США", "EUR":"Евро", "RUB":"Российский рубль", "GBP":"Фунт стерлингов",
    "JPY":"Японская иена", "CNY":"Китайский юань", "CHF":"Швейцарский франк",
    "CAD":"Канадский доллар", "AUD":"Австралийский доллар", "INR":"Индийская рупия",
    "TRY":"Турецкая лира", "AED":"Дирхам ОАЭ", "KZT":"Казахстанский тенге",
    "PLN":"Польский злотый", "SEK":"Шведская крона", "NOK":"Норвежская крона",
    "DKK":"Датская крона", "CZK":"Чешская крона", "BRL":"Бразильский реал",
    "KRW":"Южнокорейская вона",
}


def cache_get(key):
    with _cache_lock:
        item = _cache.get(key)
    if not item:
        return None, False
    value, created = item
    fresh = time.time() - created < value["ttl"] if isinstance(value, dict) else False
    return (value["data"] if isinstance(value, dict) else value), fresh


def cache_put(key, data, ttl):
    with _cache_lock:
        _cache[key] = ({"data": data, "ttl": ttl}, time.time())


def cache_read(key, allow_stale=True):
    with _cache_lock:
        item = _cache.get(key)
    if not item:
        return None, False
    payload, created = item
    age = time.time() - created
    fresh = age < payload["ttl"]
    if fresh or allow_stale:
        return payload["data"], fresh
    return None, False


def cg_headers():
    return {"x-cg-demo-api-key": CG_KEY} if CG_KEY else {}


def cg_get(path, params=None, cache_key=None, ttl=CACHE_DEFAULT):
    if cache_key:
        cached, fresh = cache_read(cache_key)
        if cached is not None and fresh:
            return cached

    response = session.get(
        f"{COINGECKO}{path}", params=params or {}, headers=cg_headers(), timeout=12
    )
    if response.status_code == 429:
        if cache_key:
            stale, _ = cache_read(cache_key, allow_stale=True)
            if stale is not None:
                return stale
        raise RuntimeError("CoinGecko temporarily rate-limited the request (429). Please wait a moment.")
    if response.status_code == 401 and not CG_KEY:
        raise RuntimeError("CoinGecko API requires a Demo API key. Add COINGECKO_API_KEY to .env.")
    response.raise_for_status()
    data = response.json()
    if cache_key:
        cache_put(cache_key, data, ttl)
    return data


def get_fiat_currencies():
    cached, fresh = cache_read("fiat_currencies")
    if cached is not None and fresh:
        return cached
    response = session.get(f"{FRANKFURTER}/currencies", timeout=12)
    response.raise_for_status()
    data = response.json()
    result = []
    for item in data:
        code = item.get("iso_code")
        if not code:
            continue
        result.append({
            "id": code, "code": code, "name": item.get("name", code),
            "name_ru": FIAT_RU.get(code, item.get("name", code)),
            "symbol": item.get("symbol", code), "type": "fiat", "icon": None,
        })
    order = {code: i for i, (code, *_rest) in enumerate(POPULAR_FIAT)}
    result.sort(key=lambda x: (order.get(x["code"], 999), x["name"]))
    cache_put("fiat_currencies", result, 86400)
    return result


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/fiat")
def fiat():
    try:
        return jsonify({"ok": True, "currencies": get_fiat_currencies()})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 502


@app.get("/api/crypto/search")
def crypto_search():
    q = request.args.get("q", "").strip()
    if not q:
        return jsonify({"ok": True, "coins": []})
    key = f"crypto_search:{q.lower()}"
    try:
        data = cg_get("/search", {"query": q}, key, SEARCH_TTL)
        coins = [{
            "id": coin["id"], "code": coin.get("symbol", "").upper(),
            "name": coin.get("name", coin["id"]), "type": "crypto",
            "icon": coin.get("large") or coin.get("thumb"),
            "rank": coin.get("market_cap_rank"),
        } for coin in data.get("coins", [])[:30]]
        return jsonify({"ok": True, "coins": coins})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 502


@app.get("/api/crypto/popular")
def crypto_popular():
    try:
        data = cg_get("/coins/markets", {
            "vs_currency": "usd", "order": "market_cap_desc", "per_page": 50,
            "page": 1, "sparkline": "false", "locale": "en",
        }, "crypto_popular", POPULAR_TTL)
        coins = [{
            "id": x["id"], "code": x.get("symbol", "").upper(), "name": x.get("name", x["id"]),
            "type": "crypto", "icon": x.get("image"), "price": x.get("current_price"),
            "change24h": x.get("price_change_percentage_24h"), "rank": x.get("market_cap_rank"),
        } for x in data]
        return jsonify({"ok": True, "coins": coins})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 502


def fiat_usd(code):
    if code == "USD":
        return 1.0
    key = f"fiat_usd:{code}"
    cached, fresh = cache_read(key)
    if cached is not None and fresh:
        return float(cached)
    response = session.get(f"{FRANKFURTER}/rate/{code}/USD", timeout=12)
    response.raise_for_status()
    rate = float(response.json()["rate"])
    cache_put(key, rate, FIAT_RATE_TTL)
    return rate


def crypto_usd_many(coin_ids):
    ids = sorted(set(coin_ids))
    if not ids:
        return {}
    result = {}
    missing = []
    for coin_id in ids:
        cached, fresh = cache_read(f"crypto_price:{coin_id}")
        if cached is not None and fresh:
            result[coin_id] = float(cached)
        else:
            missing.append(coin_id)

    if missing:
        # One request for both assets instead of one request per asset.
        params = {"ids": ",".join(missing), "vs_currencies": "usd", "include_last_updated_at": "true"}
        try:
            data = cg_get("/simple/price", params, f"crypto_batch:{','.join(missing)}", CRYPTO_PRICE_TTL)
            for coin_id in missing:
                price = data.get(coin_id, {}).get("usd")
                if price is not None:
                    price = float(price)
                    cache_put(f"crypto_price:{coin_id}", price, CRYPTO_PRICE_TTL)
                    result[coin_id] = price
        except RuntimeError as exc:
            # If the batch call was rate-limited, use any stale per-coin values.
            for coin_id in missing:
                stale, _ = cache_read(f"crypto_price:{coin_id}", allow_stale=True)
                if stale is not None:
                    result[coin_id] = float(stale)
                else:
                    raise exc

    return result


@app.get("/api/convert")
def convert():
    source = request.args.get("from", "USD").strip()
    target = request.args.get("to", "RUB").strip()
    source_type = request.args.get("from_type", "fiat")
    target_type = request.args.get("to_type", "fiat")
    source_id = request.args.get("from_id", source)
    target_id = request.args.get("to_id", target)
    try:
        amount = float(request.args.get("amount", "1"))
    except ValueError:
        return jsonify({"ok": False, "error": "Invalid amount."}), 400
    if amount < 0:
        return jsonify({"ok": False, "error": "Amount must be positive."}), 400

    try:
        pair_key = f"conversion_rate:{source_type}:{source_id}:{target_type}:{target_id}"
        cached_rate, fresh = cache_read(pair_key)
        if cached_rate is not None and fresh:
            rate = float(cached_rate)
        else:
            if source_type == "crypto" or target_type == "crypto":
                crypto_ids = []
                if source_type == "crypto": crypto_ids.append(source_id)
                if target_type == "crypto": crypto_ids.append(target_id)
                crypto_prices = crypto_usd_many(crypto_ids)
                source_usd = crypto_prices[source_id] if source_type == "crypto" else fiat_usd(source)
                target_usd = crypto_prices[target_id] if target_type == "crypto" else fiat_usd(target)
            else:
                source_usd = fiat_usd(source)
                target_usd = fiat_usd(target)
            rate = source_usd / target_usd
            cache_put(pair_key, rate, CRYPTO_PRICE_TTL if (source_type == "crypto" or target_type == "crypto") else FIAT_RATE_TTL)

        result = amount * rate
        return jsonify({
            "ok": True, "amount": amount, "result": result, "rate": rate,
            "timestamp": int(time.time()), "cached": fresh,
        })
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 502


@app.get("/api/health")
def health():
    return jsonify({"ok": True, "coingecko_key": bool(CG_KEY), "message": "Server-side market caching enabled."})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5111, debug=True)
