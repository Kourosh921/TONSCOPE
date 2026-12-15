import asyncio
import os
import re
import time
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

APP_VERSION = "1.0.0"
MAINNET_API = "https://toncenter.com/api/v3"
TESTNET_API = "https://testnet.toncenter.com/api/v3"
COINGECKO_API = "https://api.coingecko.com/api/v3"
TIMEOUT = float(os.getenv("TON_API_TIMEOUT", "12"))
API_KEY = os.getenv("TONCENTER_API_KEY", "").strip()
CACHE_SECONDS = 25
STALE_SECONDS = 180

app = FastAPI(
    title="TON Explorer API",
    description="Independent read-only TON blockchain explorer API",
    version=APP_VERSION,
)
app.mount("/static", StaticFiles(directory="static"), name="static")

_cache: dict[str, tuple[float, Any]] = {}
_external_cache: dict[str, tuple[float, Any]] = {}
_provider_lock = asyncio.Lock()
_last_provider_request = 0.0


def api_base(network: str) -> str:
    if network not in {"mainnet", "testnet"}:
        raise HTTPException(status_code=400, detail="Network must be mainnet or testnet.")
    return TESTNET_API if network == "testnet" else MAINNET_API


def rows_from(data: Any, *keys: str) -> list[dict[str, Any]]:
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in keys:
            value = data.get(key)
            if isinstance(value, list):
                return value
    return []


async def ton_get(
    path: str,
    params: dict[str, Any] | None = None,
    network: str = "mainnet",
) -> Any:
    global _last_provider_request

    base = api_base(network)
    clean_params = {k: v for k, v in (params or {}).items() if v is not None}
    cache_key = f"{network}:{path}:{sorted(clean_params.items())}"
    now = time.monotonic()
    cached = _cache.get(cache_key)
    if cached and now - cached[0] < CACHE_SECONDS:
        return cached[1]

    headers = {"Accept": "application/json", "User-Agent": f"TON Explorer/{APP_VERSION}"}
    if API_KEY:
        headers["X-API-Key"] = API_KEY

    async with _provider_lock:
        now = time.monotonic()
        cached = _cache.get(cache_key)
        if cached and now - cached[0] < CACHE_SECONDS:
            return cached[1]

        try:
            if not API_KEY:
                wait_for = 1.05 - (time.monotonic() - _last_provider_request)
                if wait_for > 0:
                    await asyncio.sleep(wait_for)

            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                response = None
                for attempt in range(3):
                    response = await client.get(
                        f"{base}{path}", params=clean_params, headers=headers
                    )
                    if response.status_code not in {429, 500, 502, 503, 504} or attempt == 2:
                        break
                    retry_after = response.headers.get("Retry-After")
                    try:
                        delay = min(max(float(retry_after), 1.0), 4.0) if retry_after else 1.0 + attempt
                    except ValueError:
                        delay = 1.0 + attempt
                    await asyncio.sleep(delay)

                _last_provider_request = time.monotonic()
                response.raise_for_status()
                data = response.json()

        except httpx.TimeoutException:
            stale = _cache.get(cache_key)
            if stale and time.monotonic() - stale[0] < STALE_SECONDS:
                return stale[1]
            raise HTTPException(status_code=504, detail="TON data provider timed out. Please retry shortly.")
        except httpx.HTTPStatusError as exc:
            stale = _cache.get(cache_key)
            if stale and time.monotonic() - stale[0] < STALE_SECONDS:
                return stale[1]
            status = exc.response.status_code
            if status == 429:
                raise HTTPException(status_code=503, detail="TON Center public rate limit reached. Please retry shortly.")
            raise HTTPException(status_code=502, detail=f"TON data provider returned HTTP {status}.")
        except (httpx.HTTPError, ValueError):
            stale = _cache.get(cache_key)
            if stale and time.monotonic() - stale[0] < STALE_SECONDS:
                return stale[1]
            raise HTTPException(status_code=502, detail="Could not read a valid response from the TON data provider.")

        _cache[cache_key] = (time.monotonic(), data)
        return data


async def external_get(url: str, cache_key: str, ttl: int = 60) -> Any:
    now = time.monotonic()
    cached = _external_cache.get(cache_key)
    if cached and now - cached[0] < ttl:
        return cached[1]
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, headers={
            "Accept": "application/json",
            "User-Agent": f"TON Explorer/{APP_VERSION}",
        }) as client:
            response = await client.get(url)
            response.raise_for_status()
            payload = response.json()
    except httpx.TimeoutException:
        stale = _external_cache.get(cache_key)
        if stale and now - stale[0] < STALE_SECONDS:
            return stale[1]
        raise HTTPException(status_code=504, detail="Market data provider timed out.")
    except httpx.HTTPStatusError as exc:
        stale = _external_cache.get(cache_key)
        if stale and now - stale[0] < STALE_SECONDS:
            return stale[1]
        if exc.response.status_code == 429:
            raise HTTPException(status_code=503, detail="Market data provider rate limit reached.")
        raise HTTPException(status_code=502, detail=f"Market data provider returned HTTP {exc.response.status_code}.")
    except (httpx.HTTPError, ValueError):
        stale = _external_cache.get(cache_key)
        if stale and now - stale[0] < STALE_SECONDS:
            return stale[1]
        raise HTTPException(status_code=502, detail="Could not read market data.")
    _external_cache[cache_key] = (time.monotonic(), payload)
    return payload


@app.get("/", include_in_schema=False)
async def home():
    return FileResponse("static/index.html")


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "service": "TON Explorer",
        "version": APP_VERSION,
        "provider": "TON Center API v3",
        "read_only": True,
    }


@app.get("/api/network")
async def network_status(network: str = "mainnet"):
    data = await ton_get("/masterchainInfo", network=network)
    last = data.get("last") or {}
    first = data.get("first") or {}
    return {
        "network": network,
        "latest_block": last.get("seqno"),
        "latest_block_time": last.get("gen_utime"),
        "latest_block_transactions": last.get("tx_count"),
        "indexed_from": first.get("seqno"),
        "last_block": last,
        "provider": "TON Center API v3",
    }


@app.get("/api/blocks")
async def latest_blocks(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
    workchain: int | None = None,
    network: str = "mainnet",
):
    return await ton_get(
        "/blocks",
        {"limit": limit, "offset": offset, "sort": "desc", "workchain": workchain},
        network,
    )


@app.get("/api/transactions")
async def latest_transactions(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
    account: str | None = None,
    network: str = "mainnet",
):
    return await ton_get(
        "/transactions",
        {"limit": limit, "offset": offset, "sort": "desc", "account": account},
        network,
    )


@app.get("/api/tokens")
async def jetton_masters(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
    network: str = "mainnet",
):
    return await ton_get("/jetton/masters", {"limit": limit, "offset": offset}, network)


@app.get("/api/jetton-transfers")
async def jetton_transfers(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
    owner_address: str | None = None,
    jetton_master: str | None = None,
    network: str = "mainnet",
):
    return await ton_get(
        "/jetton/transfers",
        {"limit": limit, "offset": offset, "sort": "desc",
         "owner_address": owner_address, "jetton_master": jetton_master},
        network,
    )


@app.get("/api/nfts")
async def nft_collections(
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
    network: str = "mainnet",
):
    return await ton_get("/nft/collections", {"limit": limit, "offset": offset}, network)


@app.get("/api/nft-items")
async def nft_items(
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
    owner_address: str | None = None,
    collection_address: str | None = None,
    network: str = "mainnet",
):
    return await ton_get(
        "/nft/items",
        {"limit": limit, "offset": offset, "owner_address": owner_address,
         "collection_address": collection_address},
        network,
    )


@app.get("/api/nft-sales")
async def nft_sales(limit: int = Query(20, ge=1, le=100), network: str = "mainnet"):
    return await ton_get("/nft/sales", {"limit": limit, "offset": 0}, network)


@app.get("/api/validators")
async def validator_cycles(network: str = "mainnet"):
    return await ton_get("/validators/cycles", {"limit": 10, "offset": 0}, network)


@app.get("/api/validator-elections")
async def validator_elections(network: str = "mainnet"):
    return await ton_get("/validators/elections", {"limit": 10, "offset": 0}, network)


@app.get("/api/account/{address}")
async def account_details(address: str, network: str = "mainnet"):
    if len(address) > 128:
        raise HTTPException(status_code=400, detail="Address is too long.")
    return await ton_get("/accountStates", {"address": address, "include_boc": "false"}, network)


@app.get("/api/account/{address}/transactions")
async def account_transactions(
    address: str,
    limit: int = Query(30, ge=1, le=100),
    network: str = "mainnet",
):
    return await ton_get(
        "/transactions",
        {"account": address, "limit": limit, "offset": 0, "sort": "desc"},
        network,
    )


@app.get("/api/account/{address}/jettons")
async def account_jettons(
    address: str,
    limit: int = Query(50, ge=1, le=100),
    network: str = "mainnet",
):
    return await ton_get(
        "/jetton/wallets",
        {"owner_address": address, "limit": limit, "offset": 0},
        network,
    )


@app.get("/api/account/{address}/nfts")
async def account_nfts(
    address: str,
    limit: int = Query(50, ge=1, le=100),
    network: str = "mainnet",
):
    return await ton_get(
        "/nft/items",
        {"owner_address": address, "limit": limit, "offset": 0},
        network,
    )


@app.get("/api/transaction/{tx_hash}")
async def transaction_details(tx_hash: str, network: str = "mainnet"):
    if len(tx_hash) > 128:
        raise HTTPException(status_code=400, detail="Transaction hash is too long.")
    return await ton_get("/transactions", {"hash": tx_hash, "limit": 10}, network)


@app.get("/api/trace/{trace_id}")
async def trace_details(trace_id: str, network: str = "mainnet"):
    if len(trace_id) > 128:
        raise HTTPException(status_code=400, detail="Trace identifier is too long.")
    return await ton_get("/traces", {"trace_id": trace_id, "limit": 20, "offset": 0}, network)


@app.get("/api/block/{seqno}")
async def block_details(seqno: int, network: str = "mainnet"):
    if seqno < 0:
        raise HTTPException(status_code=400, detail="Block sequence number must be positive.")
    return await ton_get(
        "/blocks",
        {"workchain": -1, "seqno": seqno, "limit": 10},
        network,
    )


@app.get("/api/dns/{domain}")
async def dns_lookup(domain: str, network: str = "mainnet"):
    clean = domain.strip().lower().rstrip(".")
    if len(clean) > 255 or not clean:
        raise HTTPException(status_code=400, detail="Enter a valid TON DNS domain.")
    return await ton_get("/dns/records", {"domain": clean, "limit": 20, "offset": 0}, network)


@app.get("/api/dns-auctions")
async def dns_auctions(limit: int = Query(20, ge=1, le=100), network: str = "mainnet"):
    return await ton_get("/dns/activeAuctions", {"limit": limit, "offset": 0}, network)


@app.get("/api/top-accounts")
async def top_accounts(limit: int = Query(20, ge=1, le=100), network: str = "mainnet"):
    return await ton_get("/topAccountsByBalance", {"limit": limit, "offset": 0}, network)


@app.get("/api/market")
async def market_data():
    coin_id = os.getenv("COINGECKO_COIN_ID", "the-open-network").strip()
    url = f"{COINGECKO_API}/coins/markets?vs_currency=usd&ids={coin_id}&price_change_percentage=24h%2C7d&sparkline=true"
    data = await external_get(url, f"market:{coin_id}", ttl=60)
    if not isinstance(data, list) or not data:
        raise HTTPException(status_code=503, detail="TON market data is not available from the market provider.")
    return data[0]


@app.get("/api/market/chart")
async def market_chart(days: int = Query(30, ge=1, le=365)):
    coin_id = os.getenv("COINGECKO_COIN_ID", "the-open-network").strip()
    interval = "&interval=daily" if days > 90 else ""
    url = f"{COINGECKO_API}/coins/{coin_id}/market_chart?vs_currency=usd&days={days}{interval}"
    return await external_get(url, f"market-chart:{coin_id}:{days}", ttl=300)


@app.get("/api/provider-status")
async def provider_status(network: str = "mainnet"):
    started = time.monotonic()
    await ton_get("/masterchainInfo", network=network)
    return {
        "status": "online",
        "network": network,
        "latency_ms": round((time.monotonic() - started) * 1000),
        "provider": "TON Center API v3",
        "api_key_configured": bool(API_KEY),
        "access_mode": "authenticated" if API_KEY else "public_rate_limited",
    }


@app.get("/api/search")
async def search_record(q: str = Query(..., min_length=1, max_length=128), network: str = "mainnet"):
    """Classify a public TON explorer query for the frontend router."""
    value = q.strip()
    if not value:
        raise HTTPException(status_code=400, detail="Enter an address, transaction, block or .ton domain.")
    if value.isdigit():
        return {"type": "block", "query": value}
    if value.lower().endswith(".ton"):
        return {"type": "domain", "query": value.lower()}
    if value.startswith(("EQ", "UQ", "Ef", "Uf")) or re.fullmatch(r"-?\d+:[0-9a-fA-F]{64}", value):
        return {"type": "account", "query": value}
    if re.fullmatch(r"[0-9a-fA-F]{64}", value) or re.fullmatch(r"[A-Za-z0-9_+/=-]{43,48}", value):
        return {"type": "transaction", "query": value}
    return {"type": "account", "query": value}
