# Jupiter Routing Fee Optimization

## Current Implementation

1. Jupiter connector currently uses smart routing by default:
   ```javascript
   // From jupiter.ts
   async getQuote(
     // ... other params
     onlyDirectRoutes: boolean = false,  // Always set to false
     // ... other params
   )
   ```

2. Smart routing incurs a 0.1% fee on trades, as the router uses multiple paths to find liquidity.

## Optimization Strategy

### 1. Enable Direct Routes

Add configuration option to use direct routes instead of smart routing:

```javascript
// In jupiter.config.ts
export namespace JupiterConfig {
  export interface NetworkConfig {
    allowedSlippage: string;
    priorityLevel: string;
    useDirectRoutes: boolean;  // New option
    // ...
  }
  
  export const config: NetworkConfig = {
    // ...
    useDirectRoutes: ConfigManagerV2.getInstance().get('jupiter.useDirectRoutes') || true,
    // ...
  };
}
```

### 2. Update Quote Functions

Modify the quote functions to use the configuration:

```javascript
// In quoteSwap.ts and executeSwap.ts
const quote = await jupiter.getQuote(
  tradeSide === 'BUY' ? quoteTokenInfo.address : baseTokenInfo.address,
  tradeSide === 'BUY' ? baseTokenInfo.address : quoteTokenInfo.address,
  amountValue,
  slippagePct,
  jupiter.config.useDirectRoutes,  // Use config value
  false,
  tradeSide === 'BUY' ? 'ExactOut' : 'ExactIn'
);
```

### 3. Use Shared Accounts Parameter

Add `useSharedAccounts: true` parameter to reduce gas fees:

```javascript
// In jupiter.ts
const swapObj = await this.jupiterQuoteApi.swapPost({
  swapRequest: {
    quoteResponse: quote,
    userPublicKey: wallet.publicKey.toBase58(),
    dynamicComputeUnitLimit: true,
    useSharedAccounts: true,  // Add this parameter
    // ... other params
  },
});
```

## Expected Benefits

1. **Fee Reduction**: Direct routes eliminate the 0.1% smart routing fee
2. **Gas Savings**: Using shared accounts reduces Solana network fees
3. **Execution Speed**: Potentially faster execution with simpler routing paths

## Trade-offs

1. **Liquidity Access**: Direct routes may have less liquidity for some trading pairs
2. **Price Impact**: May experience higher price impact on larger orders
3. **Best for**: High-volume pairs like BONK-USDC, JUP-USDC, WIF-USDC 