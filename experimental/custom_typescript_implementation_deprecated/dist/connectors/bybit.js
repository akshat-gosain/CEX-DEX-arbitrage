"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BybitConnector = void 0;
const bybit_api_1 = require("bybit-api");
const logger_1 = require("../utils/logger");
const bignumber_js_1 = __importDefault(require("bignumber.js"));
class BybitConnector {
    constructor(config, tradingPair) {
        this.lastOrderBookTimestamp = 0;
        this.feeRate = 0.001; // Default fee rate, will be updated
        this.isTestnet = config.testnet || false;
        this.skipValidation = config.skipValidation || false;
        this.monitorOnly = config.monitorOnly || false;
        const clientConfig = {
            key: config.apiKey,
            secret: config.apiSecret,
            testnet: this.isTestnet
        };
        // If a specific endpoint is provided, use it
        if (config.endpoint) {
            clientConfig.baseUrl = config.endpoint;
            logger_1.logger.info(`Using custom Bybit API endpoint: ${config.endpoint}`);
        }
        this.client = new bybit_api_1.RestClientV5(clientConfig);
        // Convert from BASE/QUOTE format to BASEQUOTE format used by Bybit
        this.tradingPair = tradingPair.replace('/', '');
        logger_1.logger.info(`Initializing Bybit connector for ${this.tradingPair} on ${this.isTestnet ? 'testnet' : 'mainnet'}`);
        if (this.monitorOnly) {
            logger_1.logger.info('Running in MONITOR-ONLY mode - trades will not be executed');
        }
        this.initializeConnector();
    }
    async initializeConnector() {
        try {
            // Skip validation if requested (useful for testing) or in monitor-only mode
            if (this.skipValidation || this.monitorOnly) {
                if (this.skipValidation) {
                    logger_1.logger.warn('Bybit API key validation SKIPPED for testing');
                }
                if (this.monitorOnly) {
                    logger_1.logger.warn('Bybit connector running in MONITOR-ONLY mode - account validation skipped');
                    // Test API with market data endpoints only
                    const tickerResponse = await this.client.getTickers({
                        category: 'spot',
                        symbol: this.tradingPair
                    });
                    if (tickerResponse.retCode === 0) {
                        logger_1.logger.info('Bybit market data API accessible');
                        const ticker = tickerResponse.result.list[0];
                        logger_1.logger.info(`Current ${this.tradingPair} price: ${ticker.lastPrice}`);
                    }
                    else {
                        logger_1.logger.error(`Bybit market data API error: ${tickerResponse.retMsg}`);
                    }
                }
            }
            else {
                // Validate API keys
                try {
                    const accountInfo = await this.client.getWalletBalance({
                        accountType: 'UNIFIED' // Make sure this is always 'UNIFIED' as required by Bybit API
                    });
                    if (accountInfo.retCode !== 0) {
                        throw new Error(`Failed to connect to Bybit API: ${accountInfo.retMsg}`);
                    }
                    logger_1.logger.info(`Successfully connected to Bybit ${this.isTestnet ? 'testnet' : 'mainnet'}`);
                    // Fetch trading fee rate (only if validation is not skipped)
                    await this.fetchTradingFee();
                }
                catch (error) {
                    logger_1.logger.error(`Bybit account validation failed: ${error}`);
                    logger_1.logger.warn('Switching to MONITOR-ONLY mode - trades will not be executed');
                    this.monitorOnly = true;
                }
            }
            logger_1.logger.info(`Bybit connector initialized for ${this.tradingPair}`);
            // Get trading pair details (whether monitor-only or not)
            try {
                const instruments = await this.client.getInstrumentsInfo({
                    category: 'spot',
                    symbol: this.tradingPair
                });
                if (instruments.retCode === 0 && instruments.result.list.length > 0) {
                    const symbolInfo = instruments.result.list[0];
                    logger_1.logger.info(`Trading pair details: ${JSON.stringify(symbolInfo)}`);
                }
            }
            catch (error) {
                logger_1.logger.warn(`Failed to fetch trading pair details: ${error}`);
            }
        }
        catch (error) {
            logger_1.logger.error(`Failed to initialize Bybit connector: ${error}`);
            logger_1.logger.warn('Switching to MONITOR-ONLY mode due to initialization error');
            this.monitorOnly = true;
        }
    }
    async fetchTradingFee() {
        try {
            const response = await this.client.getFeeRate({
                category: 'spot',
                symbol: this.tradingPair
            });
            if (response.retCode === 0 && response.result.list.length > 0) {
                const feeData = response.result.list[0];
                this.feeRate = parseFloat(feeData.takerFeeRate);
                logger_1.logger.info(`Updated Bybit taker fee rate: ${this.feeRate}`);
            }
            else {
                logger_1.logger.warn(`Failed to fetch Bybit fee rate, using default: ${this.feeRate}`);
            }
        }
        catch (error) {
            logger_1.logger.warn(`Error fetching fee rate: ${error}, using default: ${this.feeRate}`);
        }
    }
    async getOrderBook(depth = 20) {
        const startTime = logger_1.performanceLogger.startTimer('bybit_get_orderbook');
        try {
            const response = await this.client.getOrderbook({
                category: 'spot',
                symbol: this.tradingPair,
                limit: depth
            });
            if (response.retCode !== 0) {
                throw new Error(`Bybit API error: ${response.retMsg}`);
            }
            const result = response.result;
            const timestamp = Date.now();
            this.lastOrderBookTimestamp = timestamp;
            const orderBook = {
                bids: result.b.map(([price, quantity]) => ({
                    price: new bignumber_js_1.default(price),
                    quantity: new bignumber_js_1.default(quantity)
                })),
                asks: result.a.map(([price, quantity]) => ({
                    price: new bignumber_js_1.default(price),
                    quantity: new bignumber_js_1.default(quantity)
                })),
                timestamp
            };
            logger_1.performanceLogger.endTimer(startTime, 'bybit_get_orderbook');
            return orderBook;
        }
        catch (error) {
            logger_1.logger.error(`Failed to fetch Bybit order book: ${error}`);
            throw error;
        }
    }
    calculateVWAP(orderBook, amount, isBuy) {
        // Choose the appropriate side of the book
        const book = isBuy ? orderBook.asks : orderBook.bids;
        let totalCost = new bignumber_js_1.default(0);
        let totalQuantity = new bignumber_js_1.default(0);
        let remainingAmount = amount;
        for (const level of book) {
            const levelPrice = level.price;
            const levelQuantity = level.quantity;
            const levelAmount = bignumber_js_1.default.min(remainingAmount, levelQuantity);
            if (levelAmount.isZero())
                break;
            const levelCost = levelAmount.times(levelPrice);
            totalCost = totalCost.plus(levelCost);
            totalQuantity = totalQuantity.plus(levelAmount);
            remainingAmount = remainingAmount.minus(levelAmount);
            if (remainingAmount.isZero() || remainingAmount.isNegative())
                break;
        }
        if (totalQuantity.isZero()) {
            throw new Error(`Not enough liquidity in orderbook for ${amount.toString()}`);
        }
        // Calculate VWAP price
        const vwapPrice = totalCost.div(totalQuantity);
        // Calculate fee
        const fee = totalCost.times(this.feeRate);
        return {
            price: vwapPrice,
            quantity: totalQuantity,
            fee
        };
    }
    async executeOrder(side, amount, price) {
        const startTime = logger_1.performanceLogger.startTimer('bybit_execute_order');
        try {
            // For monitor-only mode, log order details but don't execute
            if (this.monitorOnly) {
                logger_1.logger.info(`[MONITOR MODE] Would execute ${side} order for ${amount} ${this.tradingPair} at ${price || 'MARKET'} price`);
                logger_1.logger.info(`Order execution skipped in monitor-only mode`);
                logger_1.performanceLogger.endTimer(startTime, 'bybit_execute_order');
                // Return a mock response
                return {
                    orderId: `MONITOR-${Date.now()}`,
                    symbol: this.tradingPair,
                    side: side,
                    orderType: price ? 'Limit' : 'Market',
                    price: price || 'MARKET',
                    qty: amount,
                    status: 'MONITOR_MODE',
                    createTime: Date.now()
                };
            }
            // For testnet, log order details clearly
            if (this.isTestnet) {
                logger_1.logger.info(`Executing TESTNET ${side} order for ${amount} ${this.tradingPair} at ${price || 'MARKET'} price`);
            }
            else {
                logger_1.logger.info(`Executing MAINNET ${side} order for ${amount} ${this.tradingPair} at ${price || 'MARKET'} price`);
            }
            const orderParams = {
                category: 'spot',
                symbol: this.tradingPair,
                side,
                orderType: price ? 'Limit' : 'Market',
                qty: amount,
            };
            if (price) {
                orderParams.price = price;
                orderParams.timeInForce = 'GTC';
            }
            logger_1.logger.debug(`Submitting order to Bybit: ${JSON.stringify(orderParams)}`);
            const response = await this.client.submitOrder(orderParams);
            logger_1.performanceLogger.endTimer(startTime, 'bybit_execute_order');
            if (response.retCode !== 0) {
                throw new Error(`Bybit order error: ${response.retMsg}`);
            }
            logger_1.logger.info(`Order successfully submitted to Bybit. Order ID: ${response.result.orderId}`);
            // Get more details about the order
            try {
                const orderDetails = await this.client.getActiveOrders({
                    category: 'spot',
                    orderId: response.result.orderId
                });
                if (orderDetails.retCode === 0 && orderDetails.result.list && orderDetails.result.list.length > 0) {
                    const order = orderDetails.result.list[0];
                    logger_1.logger.info(`Order details: Status=${order.orderStatus}, Price=${order.price}, Quantity=${order.qty}`);
                }
            }
            catch (error) {
                logger_1.logger.warn(`Unable to fetch order details: ${error}`);
            }
            return response.result;
        }
        catch (error) {
            logger_1.logger.error(`Failed to execute order on Bybit: ${error}`);
            throw error;
        }
    }
    async getLatestPrice() {
        try {
            const response = await this.client.getTickers({
                category: 'spot',
                symbol: this.tradingPair
            });
            if (response.retCode !== 0) {
                throw new Error(`Bybit API error: ${response.retMsg}`);
            }
            return new bignumber_js_1.default(response.result.list[0].lastPrice);
        }
        catch (error) {
            logger_1.logger.error(`Failed to fetch latest price from Bybit: ${error}`);
            throw error;
        }
    }
    isMonitoringOnly() {
        return this.monitorOnly;
    }
}
exports.BybitConnector = BybitConnector;
