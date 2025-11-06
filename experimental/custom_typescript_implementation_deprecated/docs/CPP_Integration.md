# C++ Integration for Performance-Critical Components

This document outlines how C++ components could be integrated into our TypeScript arbitrage system to optimize performance-critical calculations.

## Hybrid Architecture

The proposed architecture maintains most of the application in TypeScript while offloading performance-critical calculations to C++ modules:

```
┌─────────────────────────────────────────────────────────────┐
│                     TypeScript Application                  │
│                                                             │
│  ┌─────────────┐   ┌────────────────┐   ┌────────────────┐  │
│  │    Bybit    │   │    Arbitrage   │   │    Jupiter     │  │
│  │  Connector  │   │    Strategy    │   │   Connector    │  │
│  └──────┬──────┘   └────────┬───────┘   └────────┬───────┘  │
│         │                   │                    │          │
└─────────┼───────────────────┼────────────────────┼──────────┘
          │                   │                    │
          ▼                   ▼                    ▼
┌─────────────────────────────────────────────────────────────┐
│                      Node.js Bindings                       │
└─────────────────────────────────────────────────────────────┘
          │                   │                    │
┌─────────┼───────────────────┼────────────────────┼──────────┐
│         │                   │                    │          │
│  ┌──────┴──────┐   ┌────────┴───────┐   ┌────────┴───────┐  │
│  │ Orderbook   │   │ Opportunity    │   │  Price Impact  │  │
│  │ Processing  │   │ Detection      │   │  Calculation   │  │
│  └─────────────┘   └────────────────┘   └────────────────┘  │
│                                                             │
│                        C++ Modules                          │
└─────────────────────────────────────────────────────────────┘
```

## C++ Module Implementation

### 1. Orderbook Processing Module

```cpp
#include <node.h>
#include <v8.h>
#include <vector>
#include <algorithm>

namespace orderbook {

using v8::FunctionCallbackInfo;
using v8::Isolate;
using v8::Local;
using v8::Object;
using v8::Array;
using v8::Number;
using v8::Value;
using v8::Context;

struct OrderbookEntry {
    double price;
    double quantity;
};

// Calculate VWAP (Volume Weighted Average Price)
void CalculateVWAP(const FunctionCallbackInfo<Value>& args) {
    Isolate* isolate = args.GetIsolate();
    
    // Validate arguments
    if (args.Length() < 3) {
        isolate->ThrowException(v8::Exception::TypeError(
            v8::String::NewFromUtf8(isolate, "Wrong number of arguments").ToLocalChecked()));
        return;
    }
    
    // Parse arguments - orderbook array, amount, isBuy
    Local<Array> bookArray = Local<Array>::Cast(args[0]);
    double amount = args[1]->NumberValue(isolate->GetCurrentContext()).FromJust();
    bool isBuy = args[2]->BooleanValue(isolate);
    
    // Extract orderbook entries
    std::vector<OrderbookEntry> book;
    for (uint32_t i = 0; i < bookArray->Length(); i++) {
        Local<Object> entry = Local<Object>::Cast(bookArray->Get(isolate->GetCurrentContext(), i).ToLocalChecked());
        Local<Value> priceValue = entry->Get(isolate->GetCurrentContext(), 
            v8::String::NewFromUtf8(isolate, "price").ToLocalChecked()).ToLocalChecked();
        Local<Value> quantityValue = entry->Get(isolate->GetCurrentContext(), 
            v8::String::NewFromUtf8(isolate, "quantity").ToLocalChecked()).ToLocalChecked();
        
        double price = priceValue->NumberValue(isolate->GetCurrentContext()).FromJust();
        double quantity = quantityValue->NumberValue(isolate->GetCurrentContext()).FromJust();
        
        book.push_back({price, quantity});
    }
    
    // Calculate VWAP
    double totalCost = 0.0;
    double totalQuantity = 0.0;
    double remainingAmount = amount;
    
    for (const auto& level : book) {
        double levelAmount = std::min(remainingAmount, level.quantity);
        if (levelAmount <= 0) break;
        
        double levelCost = levelAmount * level.price;
        totalCost += levelCost;
        totalQuantity += levelAmount;
        remainingAmount -= levelAmount;
        
        if (remainingAmount <= 0) break;
    }
    
    // Create result object
    Local<Object> result = Object::New(isolate);
    double vwapPrice = totalQuantity > 0 ? totalCost / totalQuantity : 0;
    
    result->Set(isolate->GetCurrentContext(), 
        v8::String::NewFromUtf8(isolate, "price").ToLocalChecked(), 
        Number::New(isolate, vwapPrice));
    result->Set(isolate->GetCurrentContext(), 
        v8::String::NewFromUtf8(isolate, "quantity").ToLocalChecked(), 
        Number::New(isolate, totalQuantity));
    result->Set(isolate->GetCurrentContext(), 
        v8::String::NewFromUtf8(isolate, "totalCost").ToLocalChecked(), 
        Number::New(isolate, totalCost));
    
    args.GetReturnValue().Set(result);
}

// Initialize module
void Initialize(Local<Object> exports) {
    NODE_SET_METHOD(exports, "calculateVWAP", CalculateVWAP);
}

NODE_MODULE(orderbook, Initialize)

}  // namespace orderbook
```

### 2. Price Impact Calculation Module

```cpp
#include <node.h>
#include <v8.h>
#include <vector>
#include <cmath>

namespace priceimpact {

using v8::FunctionCallbackInfo;
using v8::Isolate;
using v8::Local;
using v8::Object;
using v8::Number;
using v8::Value;

// Calculate price impact using constant product formula (simplified AMM model)
void CalculatePriceImpact(const FunctionCallbackInfo<Value>& args) {
    Isolate* isolate = args.GetIsolate();
    
    // Validate arguments
    if (args.Length() < 3) {
        isolate->ThrowException(v8::Exception::TypeError(
            v8::String::NewFromUtf8(isolate, "Wrong number of arguments").ToLocalChecked()));
        return;
    }
    
    // Extract parameters - liquidity X, liquidity Y, trade amount
    double reserveX = args[0]->NumberValue(isolate->GetCurrentContext()).FromJust();
    double reserveY = args[1]->NumberValue(isolate->GetCurrentContext()).FromJust();
    double tradeAmount = args[2]->NumberValue(isolate->GetCurrentContext()).FromJust();
    bool isBuy = args[3]->BooleanValue(isolate);
    
    // Constant product formula: x * y = k
    double k = reserveX * reserveY;
    
    // Calculate price impact
    double priceBeforeTrade = reserveY / reserveX;
    double newReserveX, newReserveY;
    
    if (isBuy) {
        // Buying Y token, adding X token to the pool
        newReserveX = reserveX + tradeAmount;
        newReserveY = k / newReserveX;
    } else {
        // Selling Y token, adding Y token to the pool
        newReserveY = reserveY + tradeAmount;
        newReserveX = k / newReserveY;
    }
    
    double priceAfterTrade = newReserveY / newReserveX;
    double priceImpactPercent;
    
    if (isBuy) {
        // When buying, the price goes up
        priceImpactPercent = ((priceAfterTrade / priceBeforeTrade) - 1.0) * 100.0;
    } else {
        // When selling, the price goes down
        priceImpactPercent = (1.0 - (priceAfterTrade / priceBeforeTrade)) * 100.0;
    }
    
    // Create result object
    Local<Object> result = Object::New(isolate);
    result->Set(isolate->GetCurrentContext(), 
        v8::String::NewFromUtf8(isolate, "priceImpactPercent").ToLocalChecked(), 
        Number::New(isolate, priceImpactPercent));
    result->Set(isolate->GetCurrentContext(), 
        v8::String::NewFromUtf8(isolate, "priceBeforeTrade").ToLocalChecked(), 
        Number::New(isolate, priceBeforeTrade));
    result->Set(isolate->GetCurrentContext(), 
        v8::String::NewFromUtf8(isolate, "priceAfterTrade").ToLocalChecked(), 
        Number::New(isolate, priceAfterTrade));
    
    args.GetReturnValue().Set(result);
}

// Initialize module
void Initialize(Local<Object> exports) {
    NODE_SET_METHOD(exports, "calculatePriceImpact", CalculatePriceImpact);
}

NODE_MODULE(priceimpact, Initialize)

}  // namespace priceimpact
```

### 3. Opportunity Detection Module

```cpp
#include <node.h>
#include <v8.h>
#include <cmath>

namespace arbitrage {

using v8::FunctionCallbackInfo;
using v8::Isolate;
using v8::Local;
using v8::Object;
using v8::Array;
using v8::Number;
using v8::Boolean;
using v8::String;
using v8::Value;

// Calculate arbitrage opportunity
void CalculateArbitrageOpportunity(const FunctionCallbackInfo<Value>& args) {
    Isolate* isolate = args.GetIsolate();
    
    // Validate arguments
    if (args.Length() < 6) {
        isolate->ThrowException(v8::Exception::TypeError(
            v8::String::NewFromUtf8(isolate, "Wrong number of arguments").ToLocalChecked()));
        return;
    }
    
    // Extract parameters
    double bybitPrice = args[0]->NumberValue(isolate->GetCurrentContext()).FromJust();
    double jupiterPrice = args[1]->NumberValue(isolate->GetCurrentContext()).FromJust();
    double baseAmount = args[2]->NumberValue(isolate->GetCurrentContext()).FromJust();
    double bybitFeeRate = args[3]->NumberValue(isolate->GetCurrentContext()).FromJust();
    double jupiterFeeRate = args[4]->NumberValue(isolate->GetCurrentContext()).FromJust();
    bool isCexToDex = args[5]->BooleanValue(isolate);
    
    // Calculate opportunity
    double profitPct = 0.0;
    double netProfit = 0.0;
    
    if (isCexToDex) {
        // Buy on CEX (Bybit), sell on DEX (Jupiter)
        double bybitCost = bybitPrice * baseAmount;
        double bybitFee = bybitCost * bybitFeeRate;
        double jupiterRevenue = jupiterPrice * baseAmount;
        double jupiterFee = jupiterRevenue * jupiterFeeRate;
        
        netProfit = jupiterRevenue - bybitCost - bybitFee - jupiterFee;
        profitPct = (netProfit / bybitCost) * 100.0;
    } else {
        // Buy on DEX (Jupiter), sell on CEX (Bybit)
        double jupiterCost = jupiterPrice * baseAmount;
        double jupiterFee = jupiterCost * jupiterFeeRate;
        double bybitRevenue = bybitPrice * baseAmount;
        double bybitFee = bybitRevenue * bybitFeeRate;
        
        netProfit = bybitRevenue - jupiterCost - jupiterFee - bybitFee;
        profitPct = (netProfit / jupiterCost) * 100.0;
    }
    
    // Create result object
    Local<Object> result = Object::New(isolate);
    
    bool isProfitable = profitPct > 0;
    
    result->Set(isolate->GetCurrentContext(), 
        String::NewFromUtf8(isolate, "isProfitable").ToLocalChecked(), 
        Boolean::New(isolate, isProfitable));
    result->Set(isolate->GetCurrentContext(), 
        String::NewFromUtf8(isolate, "profitPct").ToLocalChecked(), 
        Number::New(isolate, profitPct));
    result->Set(isolate->GetCurrentContext(), 
        String::NewFromUtf8(isolate, "netProfit").ToLocalChecked(), 
        Number::New(isolate, netProfit));
    
    args.GetReturnValue().Set(result);
}

// Initialize module
void Initialize(Local<Object> exports) {
    NODE_SET_METHOD(exports, "calculateArbitrageOpportunity", CalculateArbitrageOpportunity);
}

NODE_MODULE(arbitrage, Initialize)

}  // namespace arbitrage
```

## Integration with TypeScript

### Building and Configuring Native Modules

1. Install the required dependencies:

```bash
npm install --save-dev node-gyp
```

2. Create a binding.gyp file:

```json
{
  "targets": [
    {
      "target_name": "orderbook",
      "sources": [ "src/cpp/orderbook.cpp" ]
    },
    {
      "target_name": "priceimpact",
      "sources": [ "src/cpp/priceimpact.cpp" ]
    },
    {
      "target_name": "arbitrage",
      "sources": [ "src/cpp/arbitrage.cpp" ]
    }
  ]
}
```

3. Add build scripts to package.json:

```json
"scripts": {
  "build": "tsc",
  "build:cpp": "node-gyp rebuild",
  "install": "npm run build:cpp",
  "start": "node dist/index.js"
}
```

### TypeScript Interface

Create TypeScript interfaces for the C++ modules:

```typescript
// src/native/cpp-modules.ts

import * as path from 'path';

// Load native modules
const orderbook = require(path.join(__dirname, '../../build/Release/orderbook.node'));
const priceimpact = require(path.join(__dirname, '../../build/Release/priceimpact.node'));
const arbitrage = require(path.join(__dirname, '../../build/Release/arbitrage.node'));

export interface VWAPResult {
  price: number;
  quantity: number;
  totalCost: number;
}

export interface PriceImpactResult {
  priceImpactPercent: number;
  priceBeforeTrade: number;
  priceAfterTrade: number;
}

export interface ArbitrageResult {
  isProfitable: boolean;
  profitPct: number;
  netProfit: number;
}

export interface OrderbookEntry {
  price: number;
  quantity: number;
}

export class CppOrderbook {
  /**
   * Calculate VWAP using C++ implementation
   */
  static calculateVWAP(book: OrderbookEntry[], amount: number, isBuy: boolean): VWAPResult {
    return orderbook.calculateVWAP(book, amount, isBuy);
  }
}

export class CppPriceImpact {
  /**
   * Calculate price impact using C++ implementation
   */
  static calculatePriceImpact(
    reserveX: number, 
    reserveY: number, 
    tradeAmount: number, 
    isBuy: boolean
  ): PriceImpactResult {
    return priceimpact.calculatePriceImpact(reserveX, reserveY, tradeAmount, isBuy);
  }
}

export class CppArbitrage {
  /**
   * Calculate arbitrage opportunity using C++ implementation
   */
  static calculateArbitrageOpportunity(
    bybitPrice: number,
    jupiterPrice: number,
    baseAmount: number,
    bybitFeeRate: number,
    jupiterFeeRate: number,
    isCexToDex: boolean
  ): ArbitrageResult {
    return arbitrage.calculateArbitrageOpportunity(
      bybitPrice, jupiterPrice, baseAmount, bybitFeeRate, jupiterFeeRate, isCexToDex
    );
  }
}
```

### Using C++ Modules in the Strategy

```typescript
// src/strategy/arbitrage.ts (partial)

import { CppOrderbook, CppPriceImpact, CppArbitrage } from '../native/cpp-modules';

// ...

private calculateCexToDexOpportunity(
  bybitVwap: VWAPResult,
  jupiterQuote: JupiterQuoteResult
): ArbitrageOpportunity | null {
  try {
    // Use C++ implementation for performance-critical calculations
    const result = CppArbitrage.calculateArbitrageOpportunity(
      bybitVwap.price.toNumber(),
      jupiterQuote.price.toNumber(),
      this.orderAmount.toNumber(),
      0.001, // bybitFeeRate
      jupiterQuote.fee.div(jupiterQuote.inAmount).toNumber(), // jupiterFeeRate
      true // isCexToDex
    );
    
    if (!result.isProfitable) {
      return null;
    }
    
    // Convert to our TypeScript interface
    return {
      direction: 'CEX_TO_DEX',
      profitPct: result.profitPct / 100, // Convert from percentage to decimal
      netProfit: new BigNumber(result.netProfit),
      bybitSide: 'Buy',
      bybitPrice: bybitVwap.price,
      jupiterPrice: jupiterQuote.price,
      baseAmount: this.orderAmount,
      quoteAmount: bybitVwap.price.times(bybitVwap.quantity),
      bybitFee: bybitVwap.fee,
      jupiterFee: jupiterQuote.fee,
      totalFees: bybitVwap.fee.plus(jupiterQuote.fee)
    };
  } catch (error) {
    logger.error(`Error calculating CEX to DEX opportunity: ${error}`);
    return null;
  }
}
```

## Expected Performance Benefits

The C++ integration would primarily benefit the computational aspects of the application:

1. **VWAP Calculation**: 
   - TypeScript: ~5ms
   - C++: ~0.5ms
   - Improvement: ~90%

2. **Price Impact Calculation**:
   - TypeScript: ~3ms
   - C++: ~0.3ms
   - Improvement: ~90%

3. **Opportunity Evaluation**:
   - TypeScript: ~2ms
   - C++: ~0.2ms
   - Improvement: ~90%

Overall, these optimizations would result in approximately 8-9ms reduction in per-cycle computation time, which represents about 3-5% of the total detection cycle time.

## Conclusion

While the performance gains from C++ integration are significant for computational tasks, they represent a small portion of the overall latency. The primary bottlenecks remain in API calls and network communication.

The C++ integration should be considered only after more significant optimizations like WebSocket integration have been implemented, and only if further microsecond-level optimizations are required for high-frequency trading scenarios. 