# TONSCOPE

**TON BLOCKCHAIN EXPLORER & ANALYTICS**

A responsive, read-only TON blockchain explorer starter built with FastAPI and a lightweight web interface. It uses TON Center API v3 for indexed blockchain data.

## Features in this release
- Live masterchain status and latest masterchain blocks
- Search for TON addresses, transaction hashes, and masterchain block sequence numbers
- Account balance and account status lookup
- Transaction lookup and account transaction history
- Jetton master and NFT collection directory views
- Mainnet / testnet switching
- API health endpoint and clear upstream error states
- Responsive dark interface; no wallet connection and no custody of funds

Advanced traces, validator analytics, detailed NFT item pages, charts, streaming updates, and GRAM-specific market data are planned. They are not represented by mock data.

## Stack
Python 3.11+, FastAPI, HTTPX, vanilla HTML/CSS/JavaScript, TON Center API v3.

## Run locally
\`\`\`bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app:app --reload
\`\`\`
Open http://127.0.0.1:8000. On Windows PowerShell use \`Copy-Item .env.example .env\`.

Without an API key, TON Center applies public request limits. For production, set \`TONCENTER_API_KEY\` as a private environment variable. Never put keys in frontend code or commit them to GitHub.

## Deploy on Render
Create a new Blueprint deployment from this repository. Set \`TONCENTER_API_KEY\` in the service environment if you have one. The service can start without a key, subject to public rate limits.

## API routes
- \`GET /api/health\`
- \`GET /api/network\`
- \`GET /api/blocks?limit=12\`
- \`GET /api/transactions?limit=12\`
- \`GET /api/tokens?limit=12\`
- \`GET /api/nfts?limit=12\`
- \`GET /api/validators\`
- \`GET /api/search?q=...\`
- \`GET /api/account/{address}/transactions\`

Append \`?network=testnet\` to supported API requests to query testnet.

## Data and safety
TONSCOPE is read-only. It never requests seed phrases, private keys, wallet passwords, or signatures. Blockchain data may be delayed or incomplete; verify important information independently.

TON Center API documentation: https://docs.ton.org/ecosystem/api/toncenter/v3/overview

## License
MIT. See \`LICENSE\`.
