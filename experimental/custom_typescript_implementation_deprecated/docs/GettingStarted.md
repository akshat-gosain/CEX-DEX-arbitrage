# Getting Started with Bybit-Jupiter Arbitrage

This guide will help you set up and run the Bybit-Jupiter arbitrage bot on your system.

## Prerequisites

Before starting, ensure you have:

1. **Node.js**: Version 16 or higher
2. **Bybit Account**: With API keys generated
3. **Solana Wallet**: With SOL balance for transaction fees
4. **Development Environment**: Git, terminal, and code editor

## Step 1: Clone and Install

```bash
# Clone the repository
git clone https://github.com/yourusername/bybit-jupiter-arb.git
cd bybit-jupiter-arb

# Install dependencies
npm install
```

## Step 2: Configure Environment

1. Create a `.env` file by copying the example:

```bash
cp .env.example .env
```

2. Edit the `.env` file with your credentials:

```
# Bybit API
BYBIT_API_KEY=your_bybit_api_key
BYBIT_API_SECRET=your_bybit_api_secret

# Wallet (use your own or the provided test wallet for devnet)
PHANTOM_PRIVATE_KEY=3gCzfTRuoBFaM8o3zTwovctVuEH8u82XRSKK5TVF6DMhkF8keqzpLRcNPDvfwW6zXLPCa2C83ESMRy5U3eCoWupc

# Other settings can be adjusted based on your preferences
```

## Step 3: Build the Project

```bash
npm run build
```

## Step 4: Run the Bot

```bash
npm start
```

The bot will start and log its activity to both the console and the `logs/arbitrage.log` file.

## Understanding the Output

When running, the bot will:

1. Initialize connectors to Bybit and Jupiter
2. Start checking for arbitrage opportunities at regular intervals
3. Log potential opportunities and their profitability
4. Execute trades if profitable opportunities are found

Example log output:

```
[2023-05-01 12:34:56] INFO: Starting Bybit-Jupiter Arbitrage Bot
[2023-05-01 12:34:57] INFO: Initializing Bybit connector...
[2023-05-01 12:34:58] INFO: Bybit connector initialized for SOLUSDC
[2023-05-01 12:34:59] INFO: Initializing Jupiter connector...
[2023-05-01 12:35:00] INFO: Jupiter connector initialized. Wallet: 6rUo1MnDRX3RZNJ39KPzR9ep4FgZAdcYjomL1bSnUiuP
[2023-05-01 12:35:00] INFO: Wallet SOL balance: 1.25 SOL
[2023-05-01 12:35:01] INFO: Starting arbitrage strategy for SOL/USDC
[2023-05-01 12:35:01] INFO: Min profitability: 0.5%, Order amount: 0.1 SOL
[2023-05-01 12:35:02] INFO: Found arbitrage opportunity: DEX_TO_CEX
[2023-05-01 12:35:02] INFO: Profit: 0.6423% (0.1531 USDC)
[2023-05-01 12:35:02] INFO: Bybit price: 23.65, Jupiter price: 23.51
```

## Monitoring Performance

The bot includes built-in latency tracking and will periodically log performance metrics. You can adjust the frequency and verbosity of these logs by modifying the `LOG_LEVEL` in your `.env` file.

## Testing on Devnet

For testing without risking real funds:

1. Make sure the Solana RPC URL is set to devnet:
   ```
   SOLANA_RPC_URL=https://api.devnet.solana.com
   ```

2. Use the provided Phantom wallet for devnet (already funded with SOL):
   ```
   PHANTOM_PRIVATE_KEY=3gCzfTRuoBFaM8o3zTwovctVuEH8u82XRSKK5TVF6DMhkF8keqzpLRcNPDvfwW6zXLPCa2C83ESMRy5U3eCoWupc
   ```

3. Configure Bybit to testnet mode by setting testnet to true in the codebase.

## Next Steps

After getting familiar with the basic operation, consider:

1. **Customizing Parameters**: Adjust the `MIN_PROFITABILITY`, `ORDER_AMOUNT`, and other settings
2. **Latency Optimization**: Review the LatencyAnalysis.md document for optimization strategies
3. **Fee Reduction**: Explore additional fee optimization techniques in JupiterFeeOptimization.md
4. **Production Deployment**: Set up a robust production environment for continuous operation

## Troubleshooting

Common issues and solutions:

1. **Connection errors**: Check your internet connection and firewall settings
2. **Authentication errors**: Verify your API keys are correct and have appropriate permissions
3. **Insufficient balance**: Ensure you have enough SOL for transaction fees
4. **No opportunities found**: Adjust your minimum profitability threshold or order amount

For more detailed troubleshooting, check the logs in the `logs/` directory. 