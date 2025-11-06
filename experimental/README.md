# Experimental Implementations (Deprecated)

This directory contains experimental implementations that were developed during the project for comparison and validation purposes. These implementations are no longer actively maintained but are preserved for reference.

## Contents

### Custom TypeScript Implementation (Deprecated)
- Standalone Node.js application for Bybit-Jupiter arbitrage
- Direct API integrations with both exchanges
- Custom fee optimization through manual routing
- Performance metrics and benchmarking tools

## Key Findings

The custom TypeScript implementation provided valuable insights:

1. **Feature Advantages**:
   - Manual routing configuration to avoid Jupiter's 0.1% fee
   - Detailed metrics collection and benchmarking
   - WebSocket connections for real-time data
   - Transaction explorer integration

2. **Market Validation**:
   - Confirmed limited profitable opportunities exist
   - Verified blockchain confirmation as primary bottleneck
   - Validated minimum order size requirements

## Conclusion

While the TypeScript implementation offered some specific advantages, particularly in Jupiter quote retrieval and fee optimization, the Hummingbot implementation proved superior for overall execution speed. The primary bottleneck in both implementations was Jupiter/Solana blockchain confirmation time, which cannot be substantially reduced without architectural changes. 