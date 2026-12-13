import asyncio
import os
import re
import time
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

APP_VERSION = "0.1.4"
MAINNET_API = "https://toncenter.com/api/v3"
TESTNET_API = "https://testnet.toncenter.com/api/v3"
TIMEOUT = float(os.getenv("TON_API_TIMEOUT", "12"))
API_KEY = os.getenv("TONCENTER_API_KEY", "").strip()
CACHE_SECONDS = 25
STALE_SECONDS = 180

app = FastAPI(title="TONSCOPE API", description="Read-only TON blockchain explorer API", version=APP_VERSION)
app.mount("/static", StaticFiles(directory="static"), name="static")

_cache: dict[str, tuple[float, Any]] = {}
_provider_lock = asyncio.Lock()
_last_provider_request = 0.0


def api_base(network: str) -> str:
    if network not in {"mainnet", "testnet"}:
        raise HTTPException(status_code=400, detail="Network must be mainnet or testnet.")
    return TESTNET_API if network == "testnet" else MAINNET_API


async def ton_get(path: str, params: dict[str, Any] | None = None, network: str = "mainnet") -> Any:
    global _last_provider_request

    base = api_base(network)
    clean_params = {k: v for k, v in (params or {}).items() if v is not None}
    cache_key = f"{network}:{path}:{sorted(clean_params.items())}"
    now = time.monotonic()
    cached = _cache.get(cache_key)
    if cached and now - cached[0] < CACHE_SECONDS:
        return cached[1]

    headers = {"Accept": "application/json", "User-Agent": "TONSCOPE/0.1.4"}
    if API_KEY:
        headers["X-API-Key"] = API_KEY

    async with _provider_lock:
        # Recheck after waiting: another request may have filled this cache entry.
        now = time.monotonic()
        cached = _cache.get(cache_key)
        if cached and now - cached[0] < CACHE_SECONDS:
            return cached[1]

        try:
            if not API_KEY:
                wait_for = 1.1 - (time.monotonic() - _last_provider_request)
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
                        delay = min(max(float(retry_after), 1.0), 4.0) if retry_after else 1.2 * (attempt + 1)
                    except ValueError:
                        delay = 1.2 * (attempt + 1)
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
                raise HTTPException(status_code=503, detail="TON Center public rate limit reached. Cached data is used when available; please retry shortly.")
            raise HTTPException(status_code=502, detail=f"TON data provider returned HTTP {status}.")
        except (httpx.HTTPError, ValueError):
            stale = _cache.get(cache_key)
            if stale and time.monotonic() - stale[0] < STALE_SECONDS:
                return stale[1]
            raise HTTPException(status_code=502, detail="Could not read a valid response from the TON data provider.")

        _cache[cache_key] = (time.monotonic(), data)
        return data


@app.get("/", include_in_schema=False)
async def home():
    return FileResponse("static/index.html")


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "TONSCOPE", "version": APP_VERSION, "provider": "TON Center API v3"}


@app.get("/api/network")
async def network_status(network: str = "mainnet"):
    data = await ton_get("/masterchainInfo", network=network)
    last = data.get("last") or {}
    first = data.get("first") or {}
    return {"network": network, "latest_block": last.get("seqno"), "latest_block_time": last.get("gen_utime"),
            "indexed_from": first.get("seqno"), "last_block": last, "provider": "TON Center API v3"}


@app.get("/api/blocks")
async def latest_blocks(limit: int = Query(12, ge=1, le=50), network: str = "mainnet"):
    return await ton_get("/blocks", {"limit": limit, "offset": 0, "sort": "desc"}, network)


@app.get("/api/transactions")
async def latest_transactions(limit: int = Query(12, ge=1, le=50), network: str = "mainnet"):
    return await ton_get("/transactions", {"limit": limit, "offset": 0, "sort": "desc"}, network)


@app.get("/api/tokens")
async def jetton_masters(limit: int = Query(12, ge=1, le=50), network: str = "mainnet"):
    return await ton_get("/jetton/masters", {"limit": limit, "offset": 0}, network)


@app.get("/api/nfts")
async def nft_collections(limit: int = Query(12, ge=1, le=50), network: str = "mainnet"):
    return await ton_get("/nft/collections", {"limit": limit, "offset": 0}, network)


@app.get("/api/validators")
async def validator_cycles(network: str = "mainnet"):
    return await ton_get("/validators/cycles", {"limit": 10, "offset": 0}, network)


@app.get("/api/account/{address}")
async def account_details(address: str, network: str = "mainnet"):
    if len(address) > 128:
        raise HTTPException(status_code=400, detail="Address is too long.")
    return await ton_get("/accountStates", {"address": address, "include_boc": "false"}, network)


@app.get("/api/account/{address}/transactions")
async def account_transactions(address: str, limit: int = Query(20, ge=1, le=100), network: str = "mainnet"):
    return await ton_get("/transactions", {"account": address, "limit": limit, "offset": 0, "sort": "desc"}, network)


@app.get("/api/transaction/{tx_hash}")
async def transaction_details(tx_hash: str, network: str = "mainnet"):
    if len(tx_hash) > 128:
        raise HTTPException(status_code=400, detail="Transaction hash is too long.")
    return await ton_get("/transactions", {"hash": tx_hash, "limit": 10}, network)


@app.get("/api/block/{seqno}")
async def block_details(seqno: int, network: str = "mainnet"):
    if seqno < 0:
        raise HTTPException(status_code=400, detail="Block sequence number must be positive.")
    return await ton_get("/blocks", {"workchain": -1, "seqno": seqno, "limit": 10}, network)


@app.get("/api/search")
async def search(q: str = Query(..., min_length=1, max_length=128), network: str = "mainnet"):
    value = q.strip()
    if not value:
        raise HTTPException(status_code=400, detail="Enter an address, transaction hash, or block number.")
    if value.lower().endswith(".ton"):
        data = await ton_get("/dns/records", {"domain": value.lower().rstrip("."), "limit": 20, "offset": 0}, network)
        return {"type": "domain", "query": value, "data": data}
    if value.isdigit():
        data = await ton_get("/blocks", {"workchain": -1, "seqno": int(value), "limit": 10}, network)
        return {"type": "block", "query": value, "data": data}
    if re.fullmatch(r"(?:0:[0-9a-fA-F]{64}|[EUQ][A-Za-z0-9_-]{46,50})", value):
        data = await ton_get("/accountStates", {"address": value, "include_boc": "false"}, network)
        return {"type": "account", "query": value, "data": data}
    if re.fullmatch(r"[A-Fa-f0-9]{64}", value) or (len(value) >= 40 and re.fullmatch(r"[A-Za-z0-9_+/=-]+", value)):
        data = await ton_get("/transactions", {"hash": value, "limit": 10}, network)
        return {"type": "transaction", "query": value, "data": data}
    raise HTTPException(status_code=400, detail="Search supports TON addresses, transaction hashes, or numeric masterchain block IDs.")


@app.get("/api/provider-status")
async def provider_status(network: str = "mainnet"):
    started = time.monotonic()
    await ton_get("/masterchainInfo", network=network)
    return {"status": "online", "network": network, "latency_ms": round((time.monotonic() - started) * 1000),
            "provider": "TON Center API v3", "api_key_configured": bool(API_KEY),
            "access_mode": "authenticated" if API_KEY else "public_rate_limited"}


# Extended explorer endpoints — read-only TON Center API v3.
@app.get("/api/dns/{domain}")
async def dns_lookup(domain: str, network: str = "mainnet"):
    clean = domain.strip().lower().rstrip(".")
    if len(clean) > 255 or not clean:
        raise HTTPException(status_code=400, detail="Enter a valid TON DNS domain.")
    return await ton_get("/dns/records", {"domain": clean, "limit": 20, "offset": 0}, network)


@app.get("/api/trace/{tx_hash}")
async def trace_details(tx_hash: str, network: str = "mainnet"):
    if len(tx_hash) > 128:
        raise HTTPException(status_code=400, detail="Transaction hash is too long.")
    return await ton_get("/traces", {"trace_id": tx_hash, "limit": 20, "offset": 0}, network)


@app.get("/api/jetton-transfers")
async def jetton_transfers(limit: int = Query(20, ge=1, le=100), network: str = "mainnet"):
    return await ton_get("/jetton/transfers", {"limit": limit, "offset": 0, "sort": "desc"}, network)


@app.get("/api/nft-items")
async def nft_items(limit: int = Query(20, ge=1, le=100), network: str = "mainnet"):
    return await ton_get("/nft/items", {"limit": limit, "offset": 0}, network)


@app.get("/api/top-accounts")
async def top_accounts(limit: int = Query(20, ge=1, le=100), network: str = "mainnet"):
    return await ton_get("/topAccountsByBalance", {"limit": limit, "offset": 0}, network)
