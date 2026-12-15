# Holder Rewards

Pays SOL to the holders of a Solana token, in proportion to their balance, and shows every payout on a public website.

- **Bot:** takes several random snapshots of all holders per round, calculates each share and sends SOL in batched transactions. Every payout transaction carries an on-chain memo (`Holder Rewards R12 …`).
- **Website:** key figures, round countdown, wallet lookup, payout history with explorer links, list of excluded addresses. Read-only: nobody has to connect a wallet.

## Quick start

Requires [Node.js](https://nodejs.org) 22.9 or newer (current LTS).

```
npm install
npm run setup     # setup wizard: asks everything, checks it live, writes .env
npm run check     # checks connection, token, balance and mode; sends nothing
npm test          # 20 tests, no network needed
npm run demo      # website with simulated data: http://localhost:3000
npm start         # bot + website
```

On Windows, double-click `START.bat` for a menu with all of these.

More commands: `npm run live` / `npm run testmode` (switch payouts on/off), `npm run withdraw` (move SOL out of the reward wallet), `npm run wallet:export` (show the key for a backup), `npm run cloud:env` (variables for cloud hosting), `npm run snapshot -- <TOKEN_MINT>` (list the holders of any token, read-only).

## Pre-launch mode

Without `TOKEN_MINT` the app starts in pre-launch mode: only the website runs, showing the rules that will apply from launch. No key and no token are needed. As soon as `TOKEN_MINT` and the reward wallet are set, the bot starts with the next restart.

## Where the money comes from

The bot distributes what sits in the **reward wallet**, minus `RESERVE_SOL` and minus amounts already allocated but not yet paid.

**pump.fun creator fees are claimed automatically.** Give the bot the creator wallet's key (`CREATOR_WALLET_KEYPAIR`, or `CREATOR_WALLET_SECRET` for cloud hosting; the setup wizard asks for it and checks it is really the coin's creator). At the end of every round, before the pot is calculated, it claims the fees from the bonding curve vault (`collect_creator_fee_v2`) and, after graduation, from the PumpSwap vault (`collect_coin_creator_fee`), and forwards exactly that amount to the reward wallet in the **same transaction**: all or nothing. If the reward wallet itself created the coin, no extra key is needed.

- The creator wallet is excluded from rewards automatically.
- pump.fun keeps one fee vault per creator wallet, so fees from other coins launched with the same wallet are claimed too. Launch with a dedicated wallet.
- Nothing to claim for pump.fun "holder rewards" coins (pump.fun pays holders itself), cashback coins, non-SOL pairs or coins with fee sharing. The bot logs the reason once.
- `CLAIM_CREATOR_FEES=false` turns it off. Manual deposits always work too.

## How shares are calculated

1. A round lasts `ROUND_MINUTES`. During it, `SNAPSHOTS_PER_ROUND` snapshots are taken at **random, secret** moments.
2. Weight per wallet with `WEIGHT_MODE=min`: the **lowest** balance across all snapshots. Buying right before a snapshot and selling afterwards earns almost nothing.
3. Pot = (wallet balance − reserve − already allocated) × `DISTRIBUTE_PERCENT` %.
4. Share = pot × own weight ÷ sum of all weights.
5. Amounts below `MIN_PAYOUT_SOL` are saved up. Wallets holding 0 SOL need a minimum amount (a Solana rule; the bot reads it live from the network), otherwise their share is saved up too.
6. Payouts go out in transactions with up to 18 recipients (`TRANSFERS_PER_TX`, at most 19 because of the memo).

Excluded automatically: the reward wallet, burn addresses, all **program accounts** (bonding curve, liquidity pools) and everything in `EXCLUDE_WALLETS`.

## Safety

- Use a **dedicated wallet** for rewards, never a main wallet. Keep only as much SOL in it as should be distributed.
- With `CREATOR_WALLET_*` set, the host holds the creator wallet's key too. Launch the coin with a fresh wallet that holds nothing else.
- The keypair file and `.env` are secret; `.gitignore` keeps them out of Git.
- **Mainnet lock:** the bot asks the RPC which network it really is (genesis hash). Mainnet only runs with `ALLOW_MAINNET=true`.
- **No double payouts:** every transaction is stored before it is sent. After a crash the bot checks whether it landed and records or discards it. A lock file stops two bots from running at once.
- **Restarts on hosts without a disk:** when the state is empty, the bot rebuilds rounds, totals and per-wallet history from its own memo transactions on-chain.
- `DRY_RUN=true` calculates everything but sends and stores nothing. The setup wizard starts mainnet in this mode on purpose.

## Going live on mainnet

1. Get your own RPC endpoint (e.g. Helius, free tier). The public mainnet RPC is too limited for continuous use.
2. `npm run setup`: choose mainnet, enter the token address. The wizard creates a new reward wallet in `wallet/`, asks for the creator wallet's key for automatic fee claiming and starts in test mode (`DRY_RUN=true`).
3. Back up the `wallet/` folder. With a creator key no deposit is needed: while the reward wallet is empty, the creator wallet pays the fee for the claim (about 0.002 SOL needed there). Without one, send a little SOL to the reward wallet for network fees.
4. `npm run check` (shows the claimable creator fees too), then `npm run round:dry` to see who would get how much. The test run simulates the claim without sending it.
5. `npm run live`, then `npm start`. Watch one round with a small amount first.

## Hosting

The bot has to run around the clock. Guides for Render (free), Railway, your own server (script with systemd and Caddy/HTTPS) and your own PC: **[deploy/HOSTING.md](deploy/HOSTING.md)** (German).

- The token logo is downloaded once (with IPFS fallback gateways) and served by the website itself.
- Website and bot can run separately: `npm run server` with `REWARD_WALLET_ADDRESS` and **no** key reads `state.json` from the same `DATA_DIR`.
- JSON storage is fine for a few thousand holders. For many more, a database would make sense.

## Testing on devnet

`npm run devnet:setup` creates a reward wallet, a test token, seven holders and a "pool" (PDA), and writes `.env`. The reward wallet needs about 0.1 devnet SOL first, e.g. from https://0tx.io/drip or https://faucet.solana.com. `npm run devnet:e2e` then runs a full round with a sale between two snapshots and verifies on-chain that every wallet received exactly the booked amount.

## Legal

If holders are promised a share of revenue, the token may count as a security or a crypto-asset under MiCA in the EU, with prospectus or white-paper duties, plus taxes for the project and the holders. Have this checked before launching on mainnet. The website deliberately makes no promise of returns.

## Files

| File | Purpose |
|---|---|
| `src/index.js` | Starts bot and website (`npm start`), or only the website in pre-launch mode |
| `src/engine.js` | Rounds, snapshots, allocation, payouts, crash safety |
| `src/rewards.js` | Pure calculation logic (weights, shares, selection) |
| `src/creator-fees.js` | Claims pump.fun creator fees (bonding curve and PumpSwap) and forwards them to the reward wallet |
| `src/history.js` | Payout memo and rebuilding the history from the chain |
| `src/snapshot.js` | Reads all holders from the chain (SPL Token and Token-2022) |
| `src/metadata.js` | Reads token name, symbol and logo |
| `src/server.js` | Web server and API (`/api/stats`, `/api/wallet/<address>`, `/api/health`) |
| `src/config.js` | Settings and network check |
| `src/store.js` | Saving/loading state, lock file |
| `public/` | Website (HTML, CSS, JS, self-hosted Hanken Grotesk font, OFL licence) |
| `scripts/` | Setup wizard, menu, checks, mode switch, withdraw, devnet tools, demo |
| `deploy/` | Hosting guide, Ubuntu install script, systemd service, Windows autostart |
| `test/` | Tests against a simulated Solana network |
