# Order Type Optimization Plan

## Current Implementation

Currently, the arbitrage executor uses:
- **Market orders** on Bybit for both buy and sell operations
- **Limit orders** on Jupiter (as implemented by the Jupiter connector)

```python
# Current implementation in arbitrage_executor.py
def place_buy_arbitrage_order(self):
    self.buy_order.order_id = self.place_order(
        connector_name=self.buying_market.connector_name,
        trading_pair=self.buying_market.trading_pair,
        order_type=OrderType.MARKET,  # Currently using MARKET orders
        side=TradeType.BUY,
        amount=self.order_amount,
        price=self._last_buy_price,
    )
    return self.buy_order.order_id
```

## Required Changes

### 1. Switch Bybit Orders to Limit Orders

**Motivation**: Using limit orders on Bybit will reduce fees compared to market orders.

```python
def place_buy_arbitrage_order(self):
    # Calculate a competitive limit price (slightly better than current price)
    limit_price = self._last_buy_price * Decimal("1.001")  # 0.1% buffer for buy
    
    self.buy_order.order_id = self.place_order(
        connector_name=self.buying_market.connector_name,
        trading_pair=self.buying_market.trading_pair,
        order_type=OrderType.LIMIT,  # Changed to LIMIT
        side=TradeType.BUY,
        amount=self.order_amount,
        price=limit_price,  # Use calculated limit price
    )
    return self.buy_order.order_id

def place_sell_arbitrage_order(self):
    # Calculate a competitive limit price (slightly worse than current price)
    limit_price = self._last_sell_price * Decimal("0.999")  # 0.1% buffer for sell
    
    self.sell_order.order_id = self.place_order(
        connector_name=self.selling_market.connector_name,
        trading_pair=self.selling_market.trading_pair,
        order_type=OrderType.LIMIT if self.selling_market.connector_name == "bybit" else OrderType.MARKET,  # Conditional
        side=TradeType.SELL,
        amount=self.order_amount,
        price=limit_price,  # Use calculated limit price
    )
    return self.sell_order.order_id
```

### 2. Ensure Market Orders on Jupiter

**Issue**: Jupiter connector is converting OrderType.MARKET to LIMIT orders.

**Solution**: Investigate the Jupiter connector implementation in:
- `hummingbot/connector/gateway/gateway_jupiter_connector.py`
- `hummingbot/gateway/gateway_jupiter.py`

The connector should:
1. Properly pass OrderType.MARKET to Jupiter API
2. Configure proper swap parameters for market orders
3. Not override the order type in the conversion process

## Implementation Steps

1. **Bybit Limit Orders**:
   - Modify `place_buy_arbitrage_order()` and `place_sell_arbitrage_order()`
   - Add limit price calculation with appropriate buffer (0.1-0.2%)
   - Implement conditional logic to use limit only on Bybit
   - Add appropriate timeout or cancellation logic for limit orders

2. **Jupiter Market Orders**:
   - Review Jupiter connector implementation
   - Ensure OrderType.MARKET is properly passed to Jupiter
   - Verify Jupiter Gateway API is being called with correct parameters
   - Test execution with explicit market order parameters

3. **Testing**:
   - Verify lower fees with Bybit limit orders
   - Confirm execution speed of Jupiter market orders
   - Compare end-to-end performance with current implementation

## Expected Benefits

1. **Lower Fees**: Bybit charges lower fees for limit orders vs market orders
2. **Faster Execution**: Jupiter may execute faster with proper market orders
3. **Better Fill Prices**: Limit orders may get better prices than market orders

## Potential Challenges

1. **Fill Risk**: Limit orders may not get filled if market moves quickly
2. **Complexity**: Conditional order type logic increases implementation complexity
3. **Testing**: Requires careful verification of both exchange connectors 