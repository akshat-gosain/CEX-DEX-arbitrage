"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ArbitrageStrategy = void 0;
const bignumber_js_1 = __importDefault(require("bignumber.js"));
const logger_1 = require("../utils/logger");
class ArbitrageStrategy {
    constructor(bybit, jupiter, config, latencyAnalyzer) {
        this.isRunning = false;
        this.lastOpportunityTime = 0;
        this.latencyMetrics = [];
        this.bybit = bybit;
        this.jupiter = jupiter;
        this.baseToken = config.baseToken;
        this.quoteToken = config.quoteToken;
        this.minProfitability = config.minProfitability;
        this.orderAmount = new bignumber_js_1.default(config.orderAmount);
        this.executionIntervalMs = config.executionIntervalMs;
        this.latencyAnalyzer = latencyAnalyzer;
        this.monitorOnly = config.monitorOnly || false;
        if (this.monitorOnly) {
            logger_1.logger.info('Arbitrage strategy initialized in MONITOR-ONLY mode - trades will NOT be executed');
        }
    }
    async start() {
        if (this.isRunning) {
            logger_1.logger.warn('Arbitrage strategy is already running');
            return;
        }
        this.isRunning = true;
        logger_1.logger.info(`Starting arbitrage strategy for ${this.baseToken}/${this.quoteToken}`);
        logger_1.logger.info(`Min profitability: ${this.minProfitability * 100}%, Order amount: ${this.orderAmount.toString()} ${this.baseToken}`);
        // Run once immediately
        await this.checkForArbitrageOpportunities();
        // Then set up interval
        this.intervalId = setInterval(async () => {
            try {
                await this.checkForArbitrageOpportunities();
            }
            catch (error) {
                logger_1.logger.error(`Error in arbitrage loop: ${error}`);
            }
        }, this.executionIntervalMs);
    }
    stop() {
        if (!this.isRunning) {
            logger_1.logger.warn('Arbitrage strategy is not running');
            return;
        }
        if (this.intervalId) {
            clearInterval(this.intervalId);
        }
        this.isRunning = false;
        logger_1.logger.info('Arbitrage strategy stopped');
        // Report average latency metrics
        this.reportLatencyMetrics();
    }
    reportLatencyMetrics() {
        if (this.latencyMetrics.length === 0) {
            logger_1.logger.info('No latency metrics collected');
            return;
        }
        const avgBybitOrderbook = this.latencyMetrics.reduce((sum, metrics) => sum + metrics.bybitOrderbook, 0) / this.latencyMetrics.length;
        const avgJupiterQuote = this.latencyMetrics.reduce((sum, metrics) => sum + metrics.jupiterQuote, 0) / this.latencyMetrics.length;
        const avgTotalDetection = this.latencyMetrics.reduce((sum, metrics) => sum + metrics.totalDetection, 0) / this.latencyMetrics.length;
        logger_1.logger.info('=== LATENCY METRICS ===');
        logger_1.logger.info(`Average Bybit orderbook fetch: ${avgBybitOrderbook.toFixed(2)}ms`);
        logger_1.logger.info(`Average Jupiter quote: ${avgJupiterQuote.toFixed(2)}ms`);
        logger_1.logger.info(`Average total detection: ${avgTotalDetection.toFixed(2)}ms`);
        // Execution metrics might not be available if no trades executed
        const executionMetrics = this.latencyMetrics.filter(m => m.totalExecution !== undefined);
        if (executionMetrics.length > 0) {
            const avgBybitExecution = executionMetrics.reduce((sum, metrics) => sum + (metrics.bybitExecution || 0), 0) / executionMetrics.length;
            const avgJupiterExecution = executionMetrics.reduce((sum, metrics) => sum + (metrics.jupiterExecution || 0), 0) / executionMetrics.length;
            const avgTotalExecution = executionMetrics.reduce((sum, metrics) => sum + (metrics.totalExecution || 0), 0) / executionMetrics.length;
            logger_1.logger.info(`Average Bybit execution: ${avgBybitExecution.toFixed(2)}ms`);
            logger_1.logger.info(`Average Jupiter execution: ${avgJupiterExecution.toFixed(2)}ms`);
            logger_1.logger.info(`Average total execution: ${avgTotalExecution.toFixed(2)}ms`);
        }
    }
    async checkForArbitrageOpportunities() {
        const startTime = logger_1.performanceLogger.startTimer('total_detection');
        const detectionStartTime = Date.now();
        const metrics = {
            bybitOrderbook: 0,
            jupiterQuote: 0,
            totalDetection: 0
        };
        try {
            // Step 1: Get Bybit orderbook
            const bybitStart = Date.now();
            const orderBook = await this.bybit.getOrderBook();
            metrics.bybitOrderbook = Date.now() - bybitStart;
            // Record to latency analyzer if available
            if (this.latencyAnalyzer) {
                this.latencyAnalyzer.addRecord('bybit_orderbook_fetch', metrics.bybitOrderbook, true);
            }
            // Step 2: Get Jupiter quotes for both directions
            const jupiterStart = Date.now();
            // For better performance, we can fetch both quotes in parallel
            const [cexToDexJupiterQuote, dexToCexJupiterQuote] = await Promise.all([
                // For CEX to DEX: Buy base token on CEX, sell on DEX
                this.jupiter.getQuote(this.baseToken, this.quoteToken, this.orderAmount, false),
                // For DEX to CEX: Buy base token on DEX, sell on CEX
                this.jupiter.getQuote(this.quoteToken, this.baseToken, this.orderAmount.times(orderBook.asks[0].price), // Convert base amount to quote amount
                true)
            ]);
            metrics.jupiterQuote = Date.now() - jupiterStart;
            // Record to latency analyzer if available
            if (this.latencyAnalyzer) {
                this.latencyAnalyzer.addRecord('jupiter_quote', metrics.jupiterQuote, true);
            }
            // Step 3: Calculate VWAP for Bybit for both directions
            const bybitSellVwap = this.bybit.calculateVWAP(orderBook, this.orderAmount, false);
            const bybitBuyVwap = this.bybit.calculateVWAP(orderBook, this.orderAmount, true);
            // Log price differences to help understand arbitrage opportunities
            logger_1.logger.info(`Price comparison - Bybit sell: ${bybitSellVwap.price.toString()}, Jupiter buy: ${cexToDexJupiterQuote.price.toString()}`);
            logger_1.logger.info(`Price comparison - Jupiter sell: ${dexToCexJupiterQuote.price.toString()}, Bybit buy: ${bybitBuyVwap.price.toString()}`);
            // Step 4: Find arbitrage opportunities
            const cexToDexOpp = this.calculateCexToDexOpportunity(bybitBuyVwap, cexToDexJupiterQuote);
            const dexToCexOpp = this.calculateDexToCexOpportunity(bybitSellVwap, dexToCexJupiterQuote);
            // Step 5: Choose the best opportunity
            let bestOpportunity = null;
            if (cexToDexOpp && dexToCexOpp) {
                bestOpportunity = cexToDexOpp.profitPct > dexToCexOpp.profitPct ? cexToDexOpp : dexToCexOpp;
            }
            else {
                bestOpportunity = cexToDexOpp || dexToCexOpp || null;
            }
            metrics.totalDetection = Date.now() - detectionStartTime;
            this.latencyMetrics.push(metrics);
            // Record to latency analyzer if available
            if (this.latencyAnalyzer) {
                this.latencyAnalyzer.addRecord('total_detection', metrics.totalDetection, true);
            }
            // Step 6: Execute if profitable opportunity exists
            if (bestOpportunity && bestOpportunity.profitPct > this.minProfitability) {
                logger_1.logger.info(`Found arbitrage opportunity: ${bestOpportunity.direction}`);
                // Fix: Correct the percentage display from decimal to percentage
                // Change from profitPct * 100 to profitPct which is already calculated correctly
                logger_1.logger.info(`Profit: ${(bestOpportunity.profitPct * 100).toFixed(4)}% (${bestOpportunity.netProfit.toString()} ${this.quoteToken})`);
                // Add more detailed information to better understand the prices
                logger_1.logger.info(`Bybit price: ${bestOpportunity.bybitPrice.toString()}, Jupiter price: ${bestOpportunity.jupiterPrice.toString()}`);
                // Only execute if enough time has passed since last opportunity
                // This prevents executing multiple times on the same opportunity
                if (Date.now() - this.lastOpportunityTime > 10000) {
                    this.lastOpportunityTime = Date.now();
                    await this.executeArbitrage(bestOpportunity);
                }
                else {
                    logger_1.logger.info('Skipping execution - too soon after last opportunity');
                }
            }
            else {
                // Log the best direction even if not profitable
                const priceSpread = bybitSellVwap.price.minus(dexToCexJupiterQuote.price);
                const spreadPercent = priceSpread.div(dexToCexJupiterQuote.price).times(100);
                if (bybitSellVwap.price.isGreaterThan(dexToCexJupiterQuote.price)) {
                    // Bybit sell price is higher than Jupiter buy price - DEX_TO_CEX would be the direction
                    logger_1.logger.debug(`DEX_TO_CEX price spread: ${spreadPercent.toFixed(4)}% (${priceSpread.toString()} ${this.quoteToken}), but not profitable after fees`);
                }
                else {
                    // Jupiter sell price is higher than Bybit buy price - CEX_TO_DEX would be the direction
                    const reversePriceSpread = cexToDexJupiterQuote.price.minus(bybitBuyVwap.price);
                    const reverseSpreadPercent = reversePriceSpread.div(bybitBuyVwap.price).times(100);
                    logger_1.logger.debug(`CEX_TO_DEX price spread: ${reverseSpreadPercent.toFixed(4)}% (${reversePriceSpread.toString()} ${this.quoteToken}), but not profitable after fees`);
                }
                logger_1.logger.debug('No profitable arbitrage opportunity found');
            }
        }
        catch (error) {
            logger_1.logger.error(`Error checking for arbitrage opportunities: ${error}`);
        }
    }
    calculateCexToDexOpportunity(bybitVwap, jupiterQuote) {
        try {
            logger_1.logger.debug('======= DETAILED CEX_TO_DEX CALCULATION DEBUG =======');
            // Buy on Bybit, sell on Jupiter
            const bybitCost = bybitVwap.price.times(bybitVwap.quantity);
            const jupiterRevenue = jupiterQuote.outAmount;
            logger_1.logger.debug(`Jupiter input data: price=${jupiterQuote.price.toString()}, inAmount=${jupiterQuote.inAmount.toString()}, outAmount=${jupiterQuote.outAmount.toString()}`);
            logger_1.logger.debug(`Bybit input data: price=${bybitVwap.price.toString()}, quantity=${bybitVwap.quantity.toString()}`);
            // Recalculate from scratch for accuracy
            // This will track the real cost of buying the base token on Bybit
            const actualBybitCost = new bignumber_js_1.default(bybitVwap.price)
                .times(this.orderAmount)
                .times(new bignumber_js_1.default(1).plus(new bignumber_js_1.default(bybitVwap.fee).div(bybitVwap.price).div(this.orderAmount)));
            // This will track the real revenue from selling the base token on Jupiter
            const actualJupiterRevenue = jupiterQuote.outAmount;
            // Calculate total fees explicitly
            const bybitFee = bybitVwap.fee;
            const jupiterFee = jupiterQuote.fee;
            const totalFees = bybitFee.plus(jupiterFee);
            logger_1.logger.debug(`Fees - bybitFee: ${bybitFee.toString()}, jupiterFee: ${jupiterFee.toString()}, total: ${totalFees.toString()}`);
            // Calculate net profit using the verified values
            const netProfit = actualJupiterRevenue.minus(actualBybitCost);
            // Log all the intermediate values for debugging
            logger_1.logger.warn(`CORRECTED Values - actualBybitCost: ${actualBybitCost.toString()}, actualJupiterRevenue: ${actualJupiterRevenue.toString()}, netProfit: ${netProfit.toString()}`);
            // Fix calculation - ensure divisor is non-zero and calculate profit as percentage
            let profitPct;
            if (actualBybitCost.isZero() || actualBybitCost.isNaN()) {
                logger_1.logger.warn('Invalid bybit cost value for profit calculation');
                profitPct = 0;
            }
            else {
                // Convert from decimal to percentage properly
                profitPct = netProfit.div(actualBybitCost).toNumber();
                logger_1.logger.debug(`Profit percentage calculation: ${netProfit.toString()} / ${actualBybitCost.toString()} = ${profitPct}`);
                // Validate result is a reasonable number
                if (Math.abs(profitPct) > 0.1) { // Anything over 10% is suspicious for arbitrage
                    // If profit percentage is extreme, log a warning and inspect the values
                    logger_1.logger.warn(`Unusual profit percentage calculated: ${(profitPct * 100).toFixed(4)}%`);
                    logger_1.logger.warn(`CORRECTED Values: actualJupiterRevenue=${actualJupiterRevenue.toString()}, actualBybitCost=${actualBybitCost.toString()}, netProfit=${netProfit.toString()}`);
                    // Implement a sanity check for extreme values - positive or negative
                    if (Math.abs(profitPct) > 0.05) { // cap at 5% profit/loss which is more realistic
                        logger_1.logger.warn(`Capping profit at ${profitPct > 0 ? '+' : '-'}0.05 (5%) as a sanity check`);
                        profitPct = profitPct > 0 ? 0.05 : -0.05;
                    }
                }
            }
            // Enhanced debug logging
            logger_1.logger.debug(`CEX_TO_DEX calculation summary: actualBybitCost=${actualBybitCost.toString()}, actualJupiterRevenue=${actualJupiterRevenue.toString()}, totalFees=${totalFees.toString()}, netProfit=${netProfit.toString()}, profitPct=${profitPct}`);
            logger_1.logger.debug('======= END DETAILED CALCULATION =======');
            // For testing, allow negative profitability if above our minimum threshold
            if (profitPct < this.minProfitability) {
                return null;
            }
            return {
                direction: 'CEX_TO_DEX',
                profitPct,
                netProfit,
                bybitSide: 'Buy',
                bybitPrice: bybitVwap.price,
                jupiterPrice: jupiterQuote.price,
                baseAmount: this.orderAmount,
                quoteAmount: bybitCost,
                bybitFee,
                jupiterFee,
                totalFees
            };
        }
        catch (error) {
            logger_1.logger.error(`Error calculating CEX to DEX opportunity: ${error}`);
            return null;
        }
    }
    calculateDexToCexOpportunity(bybitVwap, jupiterQuote) {
        try {
            logger_1.logger.debug('======= DETAILED DEX_TO_CEX CALCULATION DEBUG =======');
            // Buy on Jupiter, sell on Bybit
            const jupiterCost = jupiterQuote.inAmount;
            const bybitRevenue = bybitVwap.price.times(bybitVwap.quantity);
            logger_1.logger.debug(`Jupiter input data: price=${jupiterQuote.price.toString()}, inAmount=${jupiterQuote.inAmount.toString()}, outAmount=${jupiterQuote.outAmount.toString()}`);
            logger_1.logger.debug(`Bybit input data: price=${bybitVwap.price.toString()}, quantity=${bybitVwap.quantity.toString()}`);
            // Something is wrong with the calculation. Let's recalculate from scratch
            // This will track the real revenue from selling the base token on Bybit 
            const actualBybitRevenue = new bignumber_js_1.default(bybitVwap.price)
                .times(this.orderAmount)
                .times(new bignumber_js_1.default(1).minus(new bignumber_js_1.default(bybitVwap.fee).div(bybitVwap.price).div(this.orderAmount)));
            // This will track the real cost of buying the base token on Jupiter
            const actualJupiterCost = jupiterQuote.inAmount;
            // Calculate total fees explicitly to ensure they're correctly calculated
            const jupiterFee = jupiterQuote.fee;
            const bybitFee = bybitVwap.fee;
            const totalFees = jupiterFee.plus(bybitFee);
            logger_1.logger.debug(`Fees - jupiterFee: ${jupiterFee.toString()}, bybitFee: ${bybitFee.toString()}, total: ${totalFees.toString()}`);
            // Calculate net profit using the verified values
            const netProfit = actualBybitRevenue.minus(actualJupiterCost);
            // Log all the intermediate values for debugging
            logger_1.logger.warn(`CORRECTED Values - actualBybitRevenue: ${actualBybitRevenue.toString()}, actualJupiterCost: ${actualJupiterCost.toString()}, netProfit: ${netProfit.toString()}`);
            // Fix calculation - ensure divisor is non-zero and calculate profit as percentage
            let profitPct;
            if (actualJupiterCost.isZero() || actualJupiterCost.isNaN()) {
                logger_1.logger.warn('Invalid jupiter cost value for profit calculation');
                profitPct = 0;
            }
            else {
                // Convert from decimal to percentage properly
                profitPct = netProfit.div(actualJupiterCost).toNumber();
                logger_1.logger.debug(`Profit percentage calculation: ${netProfit.toString()} / ${actualJupiterCost.toString()} = ${profitPct}`);
                // Validate result is a reasonable number
                if (Math.abs(profitPct) > 0.1) { // Anything over 10% is suspicious for arbitrage
                    // If profit percentage is extreme, log a warning and inspect the values
                    logger_1.logger.warn(`Unusual profit percentage calculated: ${(profitPct * 100).toFixed(4)}%`);
                    logger_1.logger.warn(`CORRECTED Values: actualBybitRevenue=${actualBybitRevenue.toString()}, actualJupiterCost=${actualJupiterCost.toString()}, netProfit=${netProfit.toString()}`);
                    // Implement a sanity check for extreme values - positive or negative
                    if (Math.abs(profitPct) > 0.05) { // cap at 5% profit/loss which is more realistic
                        logger_1.logger.warn(`Capping profit at ${profitPct > 0 ? '+' : '-'}0.05 (5%) as a sanity check`);
                        profitPct = profitPct > 0 ? 0.05 : -0.05;
                    }
                }
            }
            // Enhanced debug logging
            logger_1.logger.debug(`DEX_TO_CEX calculation summary: actualBybitRevenue=${actualBybitRevenue.toString()}, actualJupiterCost=${actualJupiterCost.toString()}, totalFees=${totalFees.toString()}, netProfit=${netProfit.toString()}, profitPct=${profitPct}`);
            logger_1.logger.debug('======= END DETAILED CALCULATION =======');
            // For testing, allow negative profitability if above our minimum threshold
            if (profitPct < this.minProfitability) {
                return null;
            }
            return {
                direction: 'DEX_TO_CEX',
                profitPct,
                netProfit,
                bybitSide: 'Sell',
                bybitPrice: bybitVwap.price,
                jupiterPrice: jupiterQuote.price,
                baseAmount: this.orderAmount,
                quoteAmount: jupiterCost,
                jupiterFee,
                bybitFee,
                totalFees
            };
        }
        catch (error) {
            logger_1.logger.error(`Error calculating DEX to CEX opportunity: ${error}`);
            return null;
        }
    }
    async executeArbitrage(opportunity) {
        if (this.monitorOnly) {
            logger_1.logger.info(`[MONITOR MODE] Would execute ${opportunity.direction} arbitrage opportunity:`);
            logger_1.logger.info(`[MONITOR MODE] Profit: ${(opportunity.profitPct * 100).toFixed(4)}% (${opportunity.netProfit.toString()} ${this.quoteToken})`);
            logger_1.logger.info(`[MONITOR MODE] Bybit: Would ${opportunity.bybitSide} ${opportunity.baseAmount.toString()} ${this.baseToken} at ${opportunity.bybitPrice.toString()}`);
            logger_1.logger.info(`[MONITOR MODE] Jupiter: Would ${opportunity.bybitSide === 'Buy' ? 'Sell' : 'Buy'} ${opportunity.baseAmount.toString()} ${this.baseToken} at ${opportunity.jupiterPrice.toString()}`);
            logger_1.logger.info('[MONITOR MODE] Arbitrage execution skipped in monitor-only mode');
            return;
        }
        const execStartTime = logger_1.performanceLogger.startTimer('total_execution');
        const metrics = {};
        try {
            logger_1.logger.info(`Executing ${opportunity.direction} arbitrage`);
            if (opportunity.direction === 'CEX_TO_DEX') {
                // 1. Buy on Bybit
                const bybitStart = Date.now();
                await this.bybit.executeOrder('Buy', this.orderAmount.toString());
                metrics.bybitExecution = Date.now() - bybitStart;
                logger_1.logger.info(`Executed Bybit buy order for ${this.orderAmount.toString()} ${this.baseToken}`);
                // 2. Sell on Jupiter
                const jupiterStart = Date.now();
                await this.jupiter.executeSwap(this.baseToken, this.quoteToken, this.orderAmount);
                metrics.jupiterExecution = Date.now() - jupiterStart;
                logger_1.logger.info(`Executed Jupiter swap from ${this.baseToken} to ${this.quoteToken}`);
            }
            else {
                // 1. Buy on Jupiter
                const jupiterStart = Date.now();
                await this.jupiter.executeSwap(this.quoteToken, this.baseToken, opportunity.quoteAmount);
                metrics.jupiterExecution = Date.now() - jupiterStart;
                logger_1.logger.info(`Executed Jupiter swap from ${this.quoteToken} to ${this.baseToken}`);
                // 2. Sell on Bybit
                const bybitStart = Date.now();
                await this.bybit.executeOrder('Sell', this.orderAmount.toString());
                metrics.bybitExecution = Date.now() - bybitStart;
                logger_1.logger.info(`Executed Bybit sell order for ${this.orderAmount.toString()} ${this.baseToken}`);
            }
            logger_1.performanceLogger.endTimer(execStartTime, 'total_execution');
            metrics.totalExecution = Date.now() - Number(execStartTime.split('-')[1]);
            // Update latency metrics with execution data
            if (this.latencyMetrics.length > 0) {
                const lastMetric = this.latencyMetrics[this.latencyMetrics.length - 1];
                lastMetric.bybitExecution = metrics.bybitExecution;
                lastMetric.jupiterExecution = metrics.jupiterExecution;
                lastMetric.totalExecution = metrics.totalExecution;
            }
            logger_1.logger.info(`Arbitrage execution completed in ${metrics.totalExecution}ms`);
            // Fix: Display profit percentage correctly
            logger_1.logger.info(`Expected profit: ${opportunity.netProfit.toString()} ${this.quoteToken} (${(opportunity.profitPct * 100).toFixed(4)}%)`);
        }
        catch (error) {
            logger_1.logger.error(`Error executing arbitrage: ${error}`);
        }
    }
}
exports.ArbitrageStrategy = ArbitrageStrategy;
