# TON Explorer

**Independent TON blockchain explorer and network dashboard**

TON Explorer is a read-only explorer built with FastAPI and a responsive HTML/CSS/JavaScript interface. It uses TON Center API v3 for indexed blockchain records and CoinGecko for Toncoin market data.

## Included in this build

- Explorer home with live network status, recent blocks, transactions, tokens and TON market summary
- Global search for TON account addresses, transaction hashes, masterchain block sequence numbers and .ton names
- Mainnet and Testnet switching
- Block browser with Masterchain, Basechain and all-workchain filters
- Transaction lookup and trace lookup
- Account state, transaction history, Jetton wallet and NFT item views
- Jetton master directory and latest Jetton transfer feed
- NFT collections, item and sales/auction views
- TON DNS record lookup and active auction list
- Validator cycles and elections
- Market statistics and historical Toncoin price chart
- Top accounts by balance
- Local saved addresses and recent searches (stored in the browser)
- Light/dark theme, responsive desktop navigation and mobile bottom navigation
- Read-only API health and provider status pages

## Data sources and accuracy

- **Blockchain data:** TON Center API v3 (Mainnet and Testnet).
- **Market data:** CoinGecko API for Toncoin (coin ID: `the-open-network`).
- **Saved addresses and recent searches:** browser local storage only.

The explorer displays upstream data as returned by its providers. Missing values are shown as unavailable rather than fabricated. Some advanced protocol views, including a complete blockchain configuration decoder, full message-tree debugger, and full historical analytics, are not yet implemented. TON Center public endpoints may rate-limit requests; adding a private `TONCENTER_API_KEY` improves access subject to the provider's terms.

## Stack

Python 3.11+, FastAPI, HTTPX, vanilla JavaScript, HTML and CSS.

## Run locally

```bash
python -m venv .venv
# Windows PowerShell:
.venv\\Scripts\\Activate.ps1
# macOS/Linux:
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload
```

Open `http://127.0.0.1:8000`.

## Environment variables

- `TON_API_TIMEOUT`: TON Center request timeout in seconds (default: `12`).
- `TONCENTER_API_KEY`: optional TON Center API key. Keep it private.
- `COINGECKO_COIN_ID`: optional CoinGecko coin ID (default: `the-open-network`).

Do not put API keys in frontend JavaScript or commit them to GitHub.

## Deploy on Render

The repository includes `render.yaml`. Create or sync the Render service from the Blueprint. The configured health check is `/api/health`. The current service uses the Python runtime and Uvicorn.

## API routes

- `GET /api/health`
- `GET /api/network`
- `GET /api/blocks`
- `GET /api/transactions`
- `GET /api/account/{address}`
- `GET /api/account/{address}/transactions`
- `GET /api/account/{address}/jettons`
- `GET /api/account/{address}/nfts`
- `GET /api/transaction/{tx_hash}`
- `GET /api/trace/{trace_id}`
- `GET /api/tokens`
- `GET /api/jetton-transfers`
- `GET /api/nfts`
- `GET /api/nft-items`
- `GET /api/nft-sales`
- `GET /api/dns/{domain}`
- `GET /api/dns-auctions`
- `GET /api/validators`
- `GET /api/validator-elections`
- `GET /api/top-accounts`
- `GET /api/market`
- `GET /api/market/chart?days=30`
- `GET /api/provider-status`

Append `?network=testnet` to supported TON data requests to query Testnet.

## Safety and scope

TON Explorer is an independent, read-only interface. It does not connect to wallets, request seed phrases or private keys, sign transactions, or submit on-chain operations. Market and blockchain data may be delayed or incomplete; independently verify important information.

This is an independent TON blockchain explorer. It is not the gram.org service and is not affiliated with its operators.

## License

MIT. See `LICENSE`.
