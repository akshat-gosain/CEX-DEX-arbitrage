import asyncio
import logging
import time
from decimal import Decimal
from typing import Dict, Union

from hummingbot.connector.utils import split_hb_trading_pair
from hummingbot.core.data_type.common import OrderType, TradeType
from hummingbot.core.event.events import BuyOrderCreatedEvent, MarketOrderFailureEvent, SellOrderCreatedEvent
from hummingbot.core.rate_oracle.rate_oracle import RateOracle
from hummingbot.logger import HummingbotLogger
from hummingbot.strategy.script_strategy_base import ScriptStrategyBase
from hummingbot.strategy_v2.executors.arbitrage_executor.data_types import ArbitrageExecutorConfig
from hummingbot.strategy_v2.executors.executor_base import ExecutorBase
from hummingbot.strategy_v2.models.base import RunnableStatus
from hummingbot.strategy_v2.models.executors import CloseType, TrackedOrder


class ArbitrageExecutor(ExecutorBase):
    _logger = None

    # Add latency tracking dictionary
    _latency_stats = {
        "control_task_start": 0,
        "update_trade_pnl_pct_start": 0,
        "get_buy_sell_prices_start": 0,
        "buy_price_fetch_end": 0,
        "sell_price_fetch_end": 0,
        "get_buy_sell_prices_end": 0,
        "get_quote_conversion_rate_start": 0,
        "get_quote_conversion_rate_end": 0,
        "update_trade_pnl_pct_end": 0,
        "update_tx_cost_start": 0,
        "update_tx_cost_end": 0,
        "profitability_calc_end": 0,
        "execute_arbitrage_start": 0,
        "place_buy_order_start": 0,
        "connector_place_buy_start": 0,
        "connector_place_buy_end": 0,
        "place_buy_order_end": 0,
        "place_sell_order_start": 0,
        "connector_place_sell_start": 0,
        "connector_place_sell_end": 0,
        "place_sell_order_end": 0,
        "execute_arbitrage_end": 0
    }

    @classmethod
    def logger(cls) -> HummingbotLogger:
        if cls._logger is None:
            cls._logger = logging.getLogger(__name__)
        return cls._logger

    @staticmethod
    def _are_tokens_interchangeable(first_token: str, second_token: str):
        interchangeable_tokens = [
            {"WETH", "ETH"},
            {"WBTC", "BTC"},
            {"WBNB", "BNB"},
            {"WPOL", "POL"},
            {"WAVAX", "AVAX"},
            {"WONE", "ONE"},
        ]
        same_token_condition = first_token == second_token
        tokens_interchangeable_condition = any(({first_token, second_token} <= interchangeable_pair
                                                for interchangeable_pair
                                                in interchangeable_tokens))
        # for now, we will consider all the stablecoins interchangeable
        stable_coins_condition = "USD" in first_token and "USD" in second_token
        return same_token_condition or tokens_interchangeable_condition or stable_coins_condition

    def __init__(self,
                 strategy: ScriptStrategyBase,
                 config: ArbitrageExecutorConfig,
                 update_interval: float = 1.0,
                 max_retries: int = 3):
        if not self.is_arbitrage_valid(pair1=config.buying_market.trading_pair,
                                       pair2=config.selling_market.trading_pair):
            raise Exception("Arbitrage is not valid since the trading pairs are not interchangeable.")
        super().__init__(strategy=strategy,
                         connectors=[config.buying_market.connector_name, config.selling_market.connector_name],
                         config=config, update_interval=update_interval)
        self.config = config
        self.buying_market = config.buying_market
        self.selling_market = config.selling_market
        self.min_profitability = config.min_profitability
        self.order_amount = config.order_amount
        self.max_retries = max_retries

        # Order tracking
        self._buy_order: TrackedOrder = TrackedOrder()
        self._sell_order: TrackedOrder = TrackedOrder()

        self._last_buy_price = Decimal("1")
        self._last_sell_price = Decimal("1")
        self._trade_pnl_pct = Decimal("0")
        self._last_tx_cost = Decimal("0")
        self._last_buy_fee = Decimal("0")
        self._last_sell_fee = Decimal("0")
        self._current_profitability = Decimal("0")
        self._amm_gas_amount = Decimal("0")
        self._amm_gas_cost = Decimal("0")
        
        # Add startup flag to handle initialization errors
        self._startup_phase = True
        self._startup_attempts = 0
        self._max_startup_attempts = 10  # Wait for 10 cycles before entering normal mode

        # Quote asset conversion rate
        _, buy_quote_asset = split_hb_trading_pair(self.buying_market.trading_pair)
        _, sell_quote_asset = split_hb_trading_pair(self.selling_market.trading_pair)

        # Define the conversion trading pair (e.g., SOL/USDT or USDT/SOL)
        self.quote_conversion_pair = f"{sell_quote_asset}-{buy_quote_asset}"
        self.rate_oracle = RateOracle.get_instance()
        self._cumulative_failures = 0
        
        # Initialize timing keys for exchanges
        self._init_exchange_timing_keys()

    async def validate_sufficient_balance(self):
        if self.order_amount is None or self.order_amount == Decimal("0"):
            self.logger().warning("Order amount is zero or None. Using default minimum order amount.")
            self.order_amount = Decimal("0.01")
            
        base_asset_for_selling_exchange = self.connectors[self.selling_market.connector_name].get_available_balance(
            self.selling_market.trading_pair.split("-")[0])
        if self.order_amount > base_asset_for_selling_exchange:
            self.logger().info(f"Insufficient balance in exchange {self.selling_market.connector_name} "
                               f"to sell {self.selling_market.trading_pair.split('-')[0]} "
                               f"Actual: {base_asset_for_selling_exchange} --> Needed: {self.order_amount}")
            self.close_type = CloseType.INSUFFICIENT_BALANCE
            self.logger().error("Not enough budget to open position.")
            self.stop()
            return

        price = await self.get_resulting_price_for_amount(
            exchange=self.buying_market.connector_name,
            trading_pair=self.buying_market.trading_pair,
            is_buy=True,
            order_amount=self.order_amount)
        quote_asset_for_buying_exchange = self.connectors[self.buying_market.connector_name].get_available_balance(
            self.buying_market.trading_pair.split("-")[1])
        if self.order_amount * price > quote_asset_for_buying_exchange:
            self.logger().info(f"Insufficient balance in exchange {self.buying_market.connector_name} "
                               f"to buy {self.buying_market.trading_pair.split('-')[1]} "
                               f"Actual: {quote_asset_for_buying_exchange} --> Needed: {self.order_amount * price}")
            self.close_type = CloseType.INSUFFICIENT_BALANCE
            self.logger().error("Not enough budget to open position.")
            self.stop()
            return

    def is_arbitrage_valid(self, pair1, pair2):
        base_asset1, quote_asset1 = split_hb_trading_pair(pair1)
        base_asset2, quote_asset2 = split_hb_trading_pair(pair2)
        return self._are_tokens_interchangeable(base_asset1, base_asset2)

    def get_net_pnl_quote(self) -> Decimal:
        if self.close_type == CloseType.COMPLETED:
            sell_quote_amount = self.sell_order.order.executed_amount_base * self.sell_order.average_executed_price
            buy_quote_amount = self.buy_order.order.executed_amount_base * self.buy_order.average_executed_price
            return sell_quote_amount - buy_quote_amount - self.cum_fees_quote
        else:
            return Decimal("0")

    def get_net_pnl_pct(self) -> Decimal:
        if self.is_closed:
            if self.buy_order.order and self.buy_order.order.executed_amount_base > 0:
                return self.net_pnl_quote / self.buy_order.order.executed_amount_base
            else:
                return Decimal("0")
        else:
            return Decimal("0")

    def get_cum_fees_quote(self) -> Decimal:
        return self.buy_order.cum_fees_quote + self.sell_order.cum_fees_quote

    @property
    def buy_order(self) -> TrackedOrder:
        return self._buy_order

    @buy_order.setter
    def buy_order(self, value: TrackedOrder):
        self._buy_order = value

    @property
    def sell_order(self) -> TrackedOrder:
        return self._sell_order

    @sell_order.setter
    def sell_order(self, value: TrackedOrder):
        self._sell_order = value

    async def get_resulting_price_for_amount(self, exchange: str, trading_pair: str, is_buy: bool,
                                             order_amount: Decimal):
        if order_amount is None or order_amount == Decimal("0"):
            self.logger().warning(f"Zero order amount detected in get_resulting_price_for_amount. Returning Decimal(1)")
            return Decimal("1")  # Default price to avoid division by zero issues
            
        # Track the time for specific exchange-pair price quotes
        timer_key = f"{exchange}_{trading_pair}_{'buy' if is_buy else 'sell'}_start"
        self._latency_stats[timer_key] = time.time() * 1000
        
        result = await self.connectors[exchange].get_quote_price(trading_pair, is_buy, order_amount)
        
        # Record end time
        timer_key_end = f"{exchange}_{trading_pair}_{'buy' if is_buy else 'sell'}_end"
        self._latency_stats[timer_key_end] = time.time() * 1000
        
        # Comment out detailed logging to reduce clutter
        # duration = self._latency_stats[timer_key_end] - self._latency_stats[timer_key]
        # self.logger().info(f"Price quote for {exchange} {trading_pair} ({'buy' if is_buy else 'sell'}): {result} (took {duration:.2f} ms)")
        
        return result

    async def control_task(self):
        if self.status == RunnableStatus.RUNNING:
            try:
                # Handle startup phase to avoid errors while services initialize
                if self._startup_phase:
                    self._startup_attempts += 1
                    
                    # During startup phase, simply log that we're waiting for initialization
                    if self._startup_attempts <= self._max_startup_attempts:
                        # Simple check if rate oracle is ready
                        try:
                            # Do a test conversion to see if rate oracle is ready
                            rate = self.rate_oracle.get_pair_rate(self.quote_conversion_pair)
                            if rate is not None and rate > Decimal("0"):
                                self.logger().info(f"Rate oracle initialized. Conversion rate for {self.quote_conversion_pair}: {rate}")
                                self._startup_phase = False  # Exit startup phase early if rate oracle is ready
                            else:
                                self.logger().info(f"Waiting for rate oracle to initialize ({self._startup_attempts}/{self._max_startup_attempts})")
                                return  # Skip calculations during startup
                        except Exception:
                            self.logger().info(f"Waiting for rate oracle to initialize ({self._startup_attempts}/{self._max_startup_attempts})")
                            return  # Skip calculations during startup
                    else:
                        # After max attempts, exit startup phase and continue with normal operation
                        self._startup_phase = False
                        self.logger().info("Exiting startup phase. Proceeding with normal operation.")
                
                # Start timing the control task
                self._latency_stats["control_task_start"] = time.time() * 1000
                
                # Ensure order amount is valid to prevent NoneType errors
                if self.order_amount is None or self.order_amount == Decimal("0"):
                    self.logger().warning("Order amount is zero or None. Using default minimum order amount.")
                    order_amount = Decimal("0.01")
                else:
                    order_amount = self.order_amount
                
                # Timing update_trade_pnl_pct step
                self._latency_stats["update_trade_pnl_pct_start"] = time.time() * 1000
                await self.update_trade_pnl_pct()
                self._latency_stats["update_trade_pnl_pct_end"] = time.time() * 1000
                
                # Timing update_tx_cost step
                self._latency_stats["update_tx_cost_start"] = time.time() * 1000
                await self.update_tx_cost()
                self._latency_stats["update_tx_cost_end"] = time.time() * 1000
                
                # Make sure transaction cost is valid
                if self._last_tx_cost is None:
                    self._last_tx_cost = Decimal("0")
                
                # Calculate profitability with null checks to prevent division errors
                if self._trade_pnl_pct is None:
                    self._trade_pnl_pct = Decimal("0")
                    
                self._current_profitability = (self._trade_pnl_pct * order_amount - self._last_tx_cost) / order_amount
                self._latency_stats["profitability_calc_end"] = time.time() * 1000
                
                # Execute if profitable
                if self._current_profitability > self.min_profitability:
                    self.logger().info(f"Executing arbitrage: profit {self._current_profitability} > min {self.min_profitability}")
                    await self.execute_arbitrage()
                    
                    # Log latency metrics after trade execution
                    self.log_latency_metrics(force=True)
                else:
                    # Keep this line to show bot is running and making decisions
                    self.logger().info(f"Not executing: profit {self._current_profitability} <= min {self.min_profitability}")
                    
            except Exception as e:
                self.logger().error(f"Error calculating profitability: {e}")
        elif self.status == RunnableStatus.SHUTTING_DOWN:
            if self._cumulative_failures > self.max_retries:
                self.close_type = CloseType.FAILED
                self.stop()
            else:
                self.check_order_status()

    def log_latency_metrics(self, force: bool = False):
        if not force and not self.log_level <= logging.INFO:
            return  # Skip if not in debug mode and not forced
            
        # Skip printing the metrics to reduce log clutter, but keep collecting them
        # self.logger().info("============ PRICE FETCH METRICS (ms) ============")
        # for key, value in self._latency_stats.items():
        #     if "start" not in key and "end" not in key:
        #         self.logger().info(f"{key}: {value}")
        #     
        # self.logger().info("============ TRADE FETCH LATENCIES (ms) ============")
        # for key, value in self._latency_stats.items():
        #     if "start" in key:
        #         end_key = key.replace("start", "end")
        #         if end_key in self._latency_stats:
        #             duration = self._latency_stats[end_key] - value
        #             self.logger().info(f"{key[:-6]}: {duration:.2f}")
                    
        # Clear the latency stats for the next run
        if len(self._latency_stats) > 50:  # Keep memory usage in check
            self._latency_stats.clear()

    def early_stop(self, keep_position: bool = False):
        self.close_type = CloseType.EARLY_STOP
        self.stop()

    def check_order_status(self):
        if self.buy_order.order and self.buy_order.order.is_filled and \
                self.sell_order.order and self.sell_order.order.is_filled:
            self.close_type = CloseType.COMPLETED
            self.stop()

    async def execute_arbitrage(self):
        try:
            self._latency_stats["execute_arbitrage_start"] = time.time() * 1000
            
            self.logger().info(f"Executing arbitrage! Buy: {self.buying_market.connector_name} at {self._last_buy_price}, Sell: {self.selling_market.connector_name} at {self._last_sell_price}")
            self.logger().info(f"Expected profit: {self._current_profitability}, Order amount: {self.order_amount}")
            
            # Change status to shutting down to prevent concurrent execution attempts
            self._status = RunnableStatus.SHUTTING_DOWN
            
            # Place orders
            self._latency_stats["place_buy_order_start"] = time.time() * 1000
            buy_order_id = self.place_buy_arbitrage_order()
            self._latency_stats["place_buy_order_end"] = time.time() * 1000
            
            if buy_order_id:
                self.logger().info(f"Buy order placed with ID: {buy_order_id}")
            
            self._latency_stats["place_sell_order_start"] = time.time() * 1000
            sell_order_id = self.place_sell_arbitrage_order()
            self._latency_stats["place_sell_order_end"] = time.time() * 1000
            
            if sell_order_id:
                self.logger().info(f"Sell order placed with ID: {sell_order_id}")
            
            self._latency_stats["execute_arbitrage_end"] = time.time() * 1000
            
        except Exception as e:
            self.logger().error(f"Error executing arbitrage: {e}")
            self._cumulative_failures += 1

    def place_buy_arbitrage_order(self):
        self._latency_stats["connector_place_buy_start"] = time.time() * 1000
        self.buy_order.order_id = self.place_order(
            connector_name=self.buying_market.connector_name,
            trading_pair=self.buying_market.trading_pair,
            order_type=OrderType.MARKET,
            side=TradeType.BUY,
            amount=self.order_amount,
            price=self._last_buy_price,
        )
        self._latency_stats["connector_place_buy_end"] = time.time() * 1000
        return self.buy_order.order_id

    def place_sell_arbitrage_order(self):
        self._latency_stats["connector_place_sell_start"] = time.time() * 1000
        self.sell_order.order_id = self.place_order(
            connector_name=self.selling_market.connector_name,
            trading_pair=self.selling_market.trading_pair,
            order_type=OrderType.MARKET,
            side=TradeType.SELL,
            amount=self.order_amount,
            price=self._last_sell_price,
        )
        self._latency_stats["connector_place_sell_end"] = time.time() * 1000
        return self.sell_order.order_id

    async def update_tx_cost(self):
        try:
            if self.order_amount is None or self.order_amount == Decimal("0"):
                self.logger().warning("Zero order amount detected in update_tx_cost. Setting fees to zero.")
                self._last_buy_fee = Decimal("0")
                self._last_sell_fee = Decimal("0")
                self._last_tx_cost = Decimal("0")
                return
                
            base, quote = split_hb_trading_pair(trading_pair=self.buying_market.trading_pair)
            # TODO: also due the fact that we don't have a good rate oracle source we have to use a fixed token
            base_without_wrapped = base[1:] if base.startswith("W") else base
            
            try:
                buy_fee = await self.get_tx_cost_in_asset(
                    exchange=self.buying_market.connector_name,
                    trading_pair=self.buying_market.trading_pair,
                    is_buy=True,
                    order_amount=self.order_amount,
                    asset=base_without_wrapped
                )
            except Exception as e:
                self.logger().error(f"Error calculating buy fee: {e}")
                buy_fee = Decimal("0")
                
            try:
                sell_fee = await self.get_tx_cost_in_asset(
                    exchange=self.selling_market.connector_name,
                    trading_pair=self.selling_market.trading_pair,
                    is_buy=False,
                    order_amount=self.order_amount,
                    asset=base_without_wrapped)
            except Exception as e:
                self.logger().error(f"Error calculating sell fee: {e}")
                sell_fee = Decimal("0")
                
            self._last_buy_fee = buy_fee if buy_fee is not None else Decimal("0")
            self._last_sell_fee = sell_fee if sell_fee is not None else Decimal("0")
            self._last_tx_cost = self._last_buy_fee + self._last_sell_fee
        except Exception as e:
            self.logger().error(f"Error in update_tx_cost: {e}")
            # Set safe defaults
            self._last_buy_fee = Decimal("0")
            self._last_sell_fee = Decimal("0")
            self._last_tx_cost = Decimal("0")

    async def get_buy_and_sell_prices(self):
        self._latency_stats["get_buy_sell_prices_start"] = time.time() * 1000
        
        if self.order_amount is None or self.order_amount == Decimal("0"):
            self.logger().warning("Zero order amount detected in get_buy_and_sell_prices. Using default prices.")
            return Decimal("1"), Decimal("1")  # Default prices to avoid division by zero issues
        
        buy_price_task = asyncio.create_task(self.get_resulting_price_for_amount(
            exchange=self.buying_market.connector_name,
            trading_pair=self.buying_market.trading_pair,
            is_buy=True,
            order_amount=self.order_amount))
        sell_price_task = asyncio.create_task(self.get_resulting_price_for_amount(
            exchange=self.selling_market.connector_name,
            trading_pair=self.selling_market.trading_pair,
            is_buy=False,
            order_amount=self.order_amount))

        # Wait for both tasks to complete but record individual completion times
        done, pending = await asyncio.wait(
            [buy_price_task, sell_price_task], 
            return_when=asyncio.FIRST_COMPLETED
        )
        
        # Record which one completed first
        if buy_price_task in done:
            self._latency_stats["buy_price_fetch_end"] = time.time() * 1000
            buy_price = await buy_price_task
            # Wait for the second task
            sell_price = await sell_price_task
            self._latency_stats["sell_price_fetch_end"] = time.time() * 1000
        else:
            self._latency_stats["sell_price_fetch_end"] = time.time() * 1000
            sell_price = await sell_price_task
            # Wait for the second task
            buy_price = await buy_price_task
            self._latency_stats["buy_price_fetch_end"] = time.time() * 1000
            
        self._latency_stats["get_buy_sell_prices_end"] = time.time() * 1000
        return buy_price, sell_price

    async def update_trade_pnl_pct(self):
        try:
            self._latency_stats["update_trade_pnl_pct_start"] = time.time() * 1000
            self._last_buy_price, self._last_sell_price = await self.get_buy_and_sell_prices()

            # Ensure we have valid prices
            if self._last_buy_price is None or self._last_sell_price is None or self._last_buy_price == Decimal("0"):
                self.logger().warning("Invalid buy or sell prices detected, using safe defaults")
                self._last_buy_price = self._last_buy_price or Decimal("1")
                self._last_sell_price = self._last_sell_price or Decimal("1")
                self._trade_pnl_pct = Decimal("0")
                return

            # Fetch the conversion rate between quote assets
            self._latency_stats["get_quote_conversion_rate_start"] = time.time() * 1000
            conversion_rate = await self.get_quote_asset_conversion_rate()
            self._latency_stats["get_quote_conversion_rate_end"] = time.time() * 1000

            # Always ensure conversion_rate is valid
            if conversion_rate is None or conversion_rate == Decimal("0"):
                conversion_rate = Decimal("1")

            # Normalize the sell price to the same quote asset as the buy price
            normalized_sell_price = self._last_sell_price * conversion_rate

            # Calculate the profitability (PnL percentage)
            if self._last_buy_price and self._last_buy_price != Decimal("0"):
                self._trade_pnl_pct = (normalized_sell_price - self._last_buy_price) / self._last_buy_price
            else:
                self._trade_pnl_pct = Decimal("0")
                
            self._latency_stats["update_trade_pnl_pct_end"] = time.time() * 1000
                
        except Exception as e:
            self.logger().error(f"Error updating trade PnL: {e}")
            # Set safe defaults
            self._trade_pnl_pct = Decimal("0")
            if not self._last_buy_price or self._last_buy_price == Decimal("0"):
                self._last_buy_price = Decimal("1")
            if not self._last_sell_price or self._last_sell_price == Decimal("0"):
                self._last_sell_price = Decimal("1")
            self._latency_stats["update_trade_pnl_pct_end"] = time.time() * 1000

    async def get_quote_asset_conversion_rate(self) -> Decimal:
        """
        Fetch the conversion rate between the quote assets of the buying and selling markets.
        Example: For M3M3/USDT and M3M3/SOL, fetch the SOL/USDT rate.
        """
        # Fetch the conversion rate from the connector
        try:
            # Check if the quote assets are the same or effectively the same (like USDT and USDC)
            buy_quote = self.buying_market.trading_pair.split("-")[1]
            sell_quote = self.selling_market.trading_pair.split("-")[1]
            
            # If the same quote asset or both are USD stablecoins, use 1:1 ratio
            if buy_quote == sell_quote or (buy_quote.startswith("USD") and sell_quote.startswith("USD")):
                return Decimal("1")
            
            # Try to get the rate from the oracle
            conversion_rate = self.rate_oracle.get_pair_rate(self.quote_conversion_pair)
            
            # Validate the rate is a valid decimal and not zero
            if conversion_rate is None or conversion_rate == Decimal("0"):
                self.logger().warning(f"Got invalid conversion rate for {self.quote_conversion_pair}, using 1.0")
                return Decimal("1")
                
            return conversion_rate
        except Exception as e:
            self.logger().error(f"Error fetching conversion rate for {self.quote_conversion_pair}: {e}")
            return Decimal("1")  # Default to 1:1 ratio on error

    async def get_tx_cost_in_asset(self, exchange: str, trading_pair: str, is_buy: bool, order_amount: Decimal,
                                   asset: str):
        try:
            if order_amount is None or order_amount == Decimal("0"):
                self.logger().warning(f"Zero order amount detected in get_tx_cost_in_asset. Returning zero fee.")
                return Decimal("0")
                
            connector = self.connectors[exchange]
            
            # Safely get the price
            try:
                price = await self.get_resulting_price_for_amount(exchange, trading_pair, is_buy, order_amount)
                if price is None or price == Decimal("0"):
                    self.logger().warning(f"Got zero or None price in get_tx_cost_in_asset. Using 1.0")
                    price = Decimal("1")
            except Exception as e:
                self.logger().error(f"Error getting price for {exchange} {trading_pair}: {e}")
                price = Decimal("1")  # Default price to avoid errors
                
            if self.is_amm_connector(exchange=exchange):
                try:
                    gas_cost = connector.network_transaction_fee
                    if gas_cost is None or gas_cost.amount is None:
                        self.logger().warning(f"Got None gas cost for {exchange}. Using zero.")
                        return Decimal("0")
                        
                    # Make sure gas_conversion_price is not None or zero
                    gas_price = self.config.gas_conversion_price
                    if gas_price is None or gas_price == Decimal("0"):
                        self.logger().warning(f"Invalid gas conversion price. Using 1.0")
                        gas_price = Decimal("1")
                        
                    fee_result = gas_cost.amount / gas_price
                    return fee_result
                except Exception as e:
                    self.logger().error(f"Error calculating AMM gas fee for {exchange}: {e}")
                    return Decimal("0")
            else:
                try:
                    fee = connector.get_fee(
                        base_currency=asset,
                        quote_currency=asset,
                        order_type=OrderType.MARKET,
                        order_side=TradeType.BUY if is_buy else TradeType.SELL,
                        amount=order_amount,
                        price=price,
                        is_maker=False
                    )
                    
                    if fee is None:
                        self.logger().warning(f"Got None fee for {exchange}. Using zero.")
                        return Decimal("0")
                        
                    fee_result = fee.fee_amount_in_token(
                        trading_pair=trading_pair,
                        price=price,
                        order_amount=order_amount,
                        token=asset,
                        exchange=connector,
                    )
                    
                    if fee_result is None:
                        self.logger().warning(f"Got None fee_result for {exchange}. Using zero.")
                        return Decimal("0")
                        
                    return fee_result
                except Exception as e:
                    self.logger().error(f"Error calculating fee for {exchange}: {e}")
                    return Decimal("0")
        except Exception as e:
            self.logger().error(f"Unexpected error in get_tx_cost_in_asset: {e}")
            return Decimal("0")

    def process_order_created_event(self, _, market, event: Union[BuyOrderCreatedEvent, SellOrderCreatedEvent]):
        if self.buy_order.order_id == event.order_id:
            self.buy_order.order = self.get_in_flight_order(self.buying_market.connector_name, event.order_id)
            self.logger().info("Buy Order Created")
        elif self.sell_order.order_id == event.order_id:
            self.logger().info("Sell Order Created")
            self.sell_order.order = self.get_in_flight_order(self.selling_market.connector_name, event.order_id)

    def process_order_failed_event(self, _, market, event: MarketOrderFailureEvent):
        if self.buy_order.order_id == event.order_id:
            self.place_buy_arbitrage_order()
            self._cumulative_failures += 1
        elif self.sell_order.order_id == event.order_id:
            self.place_sell_arbitrage_order()
            self._cumulative_failures += 1

    def get_custom_info(self) -> Dict:
        return {
            "buy_connector": self.buying_market.connector_name,
            "sell_connector": self.selling_market.connector_name,
            "buy_pair": self.buying_market.trading_pair,
            "sell_pair": self.selling_market.trading_pair,
            "buy_price": self._last_buy_price,
            "sell_price": self._last_sell_price,
            "trade_pnl_pct": self._trade_pnl_pct,
            # "amm_gas_price": self.config.gas_conversion_price,
            # "amm_gas_amount": self._amm_gas_amount,
            # "amm_gas_cost": self._amm_gas_cost,
            # "buy_fee": self._last_buy_fee,
            # "sell_fee": self._last_sell_fee,
            # "total_fee": self._last_tx_cost,
            "tx_cost_pct": self._last_tx_cost / self.order_amount if self.order_amount is not None and self.order_amount != Decimal("0") else Decimal("0"),
            "profit_pct": self._current_profitability,
            "failures": self._cumulative_failures,
        }

    def to_format_status(self):
        lines = []
        if self._last_buy_price and self._last_sell_price:
            trade_pnl_pct = (self._last_sell_price - self._last_buy_price) / self._last_buy_price
            tx_cost_pct = self._last_tx_cost / self.order_amount if self.order_amount is not None and self.order_amount != Decimal("0") else Decimal("0")
            base, quote = split_hb_trading_pair(trading_pair=self.buying_market.trading_pair)
            lines.extend([f"""
    Arbitrage Status: {self.status} | Close Type: {self.close_type}
    - BUY: {self.buying_market.connector_name}:{self.buying_market.trading_pair}  --> SELL: {self.selling_market.connector_name}:{self.selling_market.trading_pair} | Amount: {self.order_amount:.2f}
    - Trade PnL (%): {trade_pnl_pct * 100:.2f} % | TX Cost (%): -{tx_cost_pct * 100:.2f} % | Net PnL (%): {(trade_pnl_pct - tx_cost_pct) * 100:.2f} %
    -------------------------------------------------------------------------------
    """])
            if self.close_type == CloseType.COMPLETED:
                lines.extend([f"Total Profit (%): {self.net_pnl_pct * 100:.2f} | Total Profit ({quote}): {self.net_pnl_quote:.4f}"])
            return lines
        else:
            msg = ["There was an error while formatting the status for the executor."]
            self.logger().warning(msg)
            return lines.extend(msg)

    # Add this method to initialize exchange-specific timing keys
    def _init_exchange_timing_keys(self):
        # Add exchange-specific timing keys to the stats dictionary
        buy_exchange = self.buying_market.connector_name
        buy_pair = self.buying_market.trading_pair
        sell_exchange = self.selling_market.connector_name
        sell_pair = self.selling_market.trading_pair
        
        # Add keys for buy exchange
        self._latency_stats[f"{buy_exchange}_{buy_pair}_buy_start"] = 0
        self._latency_stats[f"{buy_exchange}_{buy_pair}_buy_end"] = 0
        
        # Add keys for sell exchange
        self._latency_stats[f"{sell_exchange}_{sell_pair}_sell_start"] = 0
        self._latency_stats[f"{sell_exchange}_{sell_pair}_sell_end"] = 0
