# Bybit-Jupiter Arbitrage Bot

A high-performance arbitrage system that identifies and executes on price discrepancies between Bybit (CEX) and Jupiter on Solana (DEX), optimized for latency and fees.

## Project Overview

This project implements an arbitrage system between Bybit (CEX) and Jupiter on Solana (DEX), utilizing Hummingbot-inspired logic. The system:

- Monitors price differences between platforms in real-time
- Optimizes for minimal latency with comprehensive performance metrics
- Reduces fees through manual routing on Jupiter
- Implements sophisticated pricing models with VWAP and price impact
- Supports bidirectional arbitrage (CEX→DEX and DEX→CEX)

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/bybit-jupiter-arb.git
   cd bybit-jupiter-arb
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure your environment:
   ```bash
   cp env.example .env
   ```
   Edit the `.env` file with your API keys and settings

4. Build the project:
   ```bash
   npm run build
   ```

## Configuration Options

Key configuration parameters in `.env`:

| Parameter | Description | Default |
|-----------|-------------|---------|
| `SOLANA_RPC_URL` | Solana RPC endpoint | https://api.devnet.solana.com |
| `BYBIT_API_KEY` | Your Bybit API key | (Required) |
| `BYBIT_API_SECRET` | Your Bybit API secret | (Required) |
| `SOLANA_PRIVATE_KEY` | Your Solana wallet private key | (Required) |
| `MIN_PROFITABILITY` | Minimum profit threshold (0.005 = 0.5%) | 0.005 |
| `ORDER_AMOUNT` | Base token amount for each arbitrage | 0.1 |
| `TRADING_PAIR` | Trading pair in BASE/QUOTE format | SOL/USDC |
| `SLIPPAGE_BPS` | Allowed slippage in basis points (100 = 1%) | 100 |
| `EXECUTION_INTERVAL_MS` | How often to check for opportunities (ms) | 2000 |
| `MANUAL_ROUTING` | Use manual routing on Jupiter to reduce fees | true |

## Running the Project

### Main Arbitrage Bot
```bash
# Start the bot in monitor-only mode (default)
npm start
```

The bot will run in monitor-only mode by default, which detects opportunities without executing trades. To enable actual trading, edit the `.env` file and set `monitorOnly` to false.

### Testing Functionality

#### 1. Testing Connections
Verify connectivity to both Bybit and Jupiter:
```bash
npm run test-connections
```

#### 2. Testing Exchange APIs
Test the Bybit API:
```bash
npm run test-bybit
```

Test the Jupiter API:
```bash
npm run test-jupiter
```

#### 3. Checking Wallet Balances
View current wallet balances on both platforms:
```bash
npm run check-balances
```

#### 4. Fee Optimization Testing
Test and compare different Jupiter routing options to analyze fee differences:
```bash
npm run test-jupiter-routing
```

#### 5. Running Arbitrage
Run the arbitrage:
```bash
npm start
```

#### 6. Latency Analysis
Run the latency benchmark to measure performance metrics:
```bash
npm run latency-benchmark
```

Generate a comprehensive latency report:
```bash
npm run latency-report
```

#### 7. Development Utilities
Request SOL from faucet (for devnet testing only):
```bash
npm run request-sol
```


## Performance Metrics

The system collects detailed performance metrics during operation:

- Component-level latency measurements
- API call timing and success rates
- Price impact analysis
- Fee optimization results

Results are saved to the `logs` directory for analysis.

## Key Implementation Features

### 1. Latency Optimization
- Parallel API requests using Promise.all
- WebSocket connections for real-time updates
- Component-level performance tracking
- Optimized RPC node selection

### 2. Fee Reduction
- Manual routing on Jupiter to avoid 0.1% fee
- Route prioritization for exchanges with lowest fees
- Fee impact calculation in profitability model

### 3. Advanced Pricing Model
- VWAP calculation for accurate pricing
- Order book depth analysis
- Price impact estimation based on trade size
- Slippage protection mechanisms

### 4. Risk Management
- Configurable profitability thresholds
- Maximum trade size limits
- Execution safeguards

## Implementation Details

Key files and their functionality:

- `src/index.ts` - Main application entry point
- `src/connectors/bybit.ts` - Bybit exchange integration
- `src/connectors/jupiter.ts` - Jupiter DEX integration with fee optimization
- `src/strategy/arbitrage.ts` - Core arbitrage detection and execution logic
- `src/analysis/latency-benchmark.ts` - Performance measurement tools

## Documentation

Additional documentation is available in the `docs` directory:

- `LatencyAnalysis.md` - Detailed latency findings and optimization paths
- `JupiterFeeOptimization.md` - Fee reduction strategies and results
- `Implementation.md` - System architecture and component details
- `OptimizationPlan.md` - Future performance improvement roadmap
- `CPP_Integration.md` - Exploration of C++ integration for critical components

## Contact

For questions or support, please contact the development team via Slack.