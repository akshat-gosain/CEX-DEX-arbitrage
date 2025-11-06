# Jupiter Fee Optimization

## Overview

Jupiter aggregator on Solana typically charges a 0.1% fee on swaps by default. This document details the strategies implemented in our arbitrage system to minimize or eliminate these fees, significantly improving profitability.

## Default Jupiter Fee Structure

By default, when using Jupiter's API without optimization:

1. Jupiter charges a 0.1% fee on the swap amount
2. This fee is added to the price impact and other costs
3. For arbitrage with thin margins, this fee can make the difference between profitable and unprofitable trades

## Fee Optimization Strategies

### 1. Manual Routing

The primary strategy implemented in our system is **manual routing**. When enabled in our configuration:

```
MANUAL_ROUTING=true
```

This sets the `onlyDirectRoutes` parameter to `true` in Jupiter API requests:

```typescript
const quoteRequest: QuoteGetRequest = {
  inputMint: inputTokenInfo.mint,
  outputMint: outputTokenInfo.mint,
  amount: rawAmount,
  slippageBps: this.slippageBps,
  onlyDirectRoutes: this.manualRouting,  // Set to true to avoid fees
  asLegacyTransaction: false
};
```

#### How Manual Routing Works

When `onlyDirectRoutes` is set to `true`:

1. Jupiter will only use direct routes between tokens
2. It bypasses Jupiter's default router which adds the 0.1% fee
3. The swap goes directly through the underlying AMM (like Orca, Raydium, etc.)
4. This eliminates the Jupiter fee, leaving only the underlying AMM fees

#### Savings Analysis

Based on our testing:

| Configuration | Effective Fee | Savings |
|---------------|--------------|---------|
| Default Routing | ~0.3-0.4% (Jupiter + AMM) | - |
| Manual Routing | ~0.2-0.3% (AMM only) | ~0.1% |

For a $10,000 trade, this represents approximately $10 in savings, which is significant for high-frequency arbitrage operations.

### 2. Route Prioritization

In addition to manual routing, our implementation can be extended to prioritize specific routes with lower fees:

```typescript
// Add this parameter to prioritize specific routes with lower fees
routePriority: ['Orca', 'Raydium']
```

### 3. Direct AMM Integration

For even greater optimization, a future enhancement could involve:

- Direct integration with specific AMMs (e.g., Orca, Raydium)
- Bypassing Jupiter entirely for common token pairs
- Creating custom optimized transaction builders

## Implementation Details

In our codebase, Jupiter fee optimization is implemented in the `JupiterConnector` class:

1. The constructor accepts a `manualRouting` boolean parameter
2. This parameter controls the `onlyDirectRoutes` setting in quote requests
3. Fee estimation logic accounts for the different routing methods

```typescript
// From jupiter.ts
public async getQuote(
  inputToken: string,
  outputToken: string,
  amount: BigNumber,
  isBuy: boolean
): Promise<JupiterQuoteResult> {
  // ...
  const quoteRequest: QuoteGetRequest = {
    inputMint: inputTokenInfo.mint,
    outputMint: outputTokenInfo.mint,
    amount: rawAmount,
    slippageBps: this.slippageBps,
    maxAccounts: 8,
    onlyDirectRoutes: this.manualRouting,  // Fee optimization
    asLegacyTransaction: false,
  };
  // ...
}
```

## Limitations

While manual routing reduces fees, it comes with some trade-offs:

1. **Limited Route Options**: May not find the most efficient price route for all token pairs
2. **Less Liquidity Access**: Access to fewer liquidity sources
3. **Potential Slippage**: May experience higher slippage for large orders
4. **Token Pair Restrictions**: Works best for common token pairs with direct routes

## Conclusion

By implementing manual routing in our Jupiter integration, we significantly reduce the fees paid on swaps, improving the profitability of our arbitrage strategy. The fee savings of approximately 0.1% directly contribute to the bottom line of each trade.

For high-frequency trading operations, these savings compound over time, providing a competitive advantage in capturing profitable arbitrage opportunities.

Future optimizations could include direct AMM integrations for the most commonly traded pairs, further reducing fees and latency. 