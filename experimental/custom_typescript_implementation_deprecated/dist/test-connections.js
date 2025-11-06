"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const bybit_1 = require("./connectors/bybit");
const jupiter_1 = require("./connectors/jupiter");
const logger_1 = require("./utils/logger");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const bignumber_js_1 = __importDefault(require("bignumber.js"));
// Load environment variables
dotenv_1.default.config();
async function createLogDirectory() {
    const logDir = path_1.default.join(process.cwd(), 'logs');
    if (!fs_1.default.existsSync(logDir)) {
        fs_1.default.mkdirSync(logDir);
    }
}
async function testConnections() {
    try {
        // Create logs directory if it doesn't exist
        await createLogDirectory();
        logger_1.logger.info('Starting connection test');
        // Parse environment variables
        const bybitApiKey = process.env.BYBIT_API_KEY;
        const bybitApiSecret = process.env.BYBIT_API_SECRET;
        const bybitApiEndpoint = process.env.BYBIT_API_ENDPOINT || 'https://api-testnet.bybit.com';
        const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
        const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
        const tradingPair = process.env.TRADING_PAIR || 'SOL/USDC';
        const slippageBps = parseInt(process.env.SLIPPAGE_BPS || '100');
        const manualRouting = process.env.MANUAL_ROUTING === 'true';
        const feeOptimizationLevel = (process.env.FEE_OPTIMIZATION_LEVEL || 'basic');
        const routePriority = process.env.ROUTE_PRIORITY ? process.env.ROUTE_PRIORITY.split(',') : [];
        // Validate required environment variables
        if (!bybitApiKey || !bybitApiSecret) {
            throw new Error('Bybit API credentials not found in environment variables');
        }
        if (!solanaPrivateKey) {
            throw new Error('Solana private key not found in environment variables');
        }
        // Test Bybit connection with skipping validation for testing
        logger_1.logger.info('Testing Bybit connector...');
        logger_1.logger.info(`Using Bybit API endpoint: ${bybitApiEndpoint}`);
        // First test just the ticker endpoint without validation
        try {
            logger_1.logger.info('Testing Bybit API endpoint with public endpoint...');
            // Set skipValidation to true to avoid API key errors during testing
            const bybit = new bybit_1.BybitConnector({
                apiKey: bybitApiKey,
                apiSecret: bybitApiSecret,
                testnet: true,
                endpoint: bybitApiEndpoint,
                skipValidation: true
            }, tradingPair);
            // Test ticker API which doesn't require authentication
            logger_1.logger.info('Attempting to fetch ticker data (public endpoint)...');
            const tickerData = await bybit.getLatestPrice();
            logger_1.logger.info(`Successfully fetched ticker data. Latest price: ${tickerData.toString()}`);
            // Test order book fetch 
            logger_1.logger.info('Testing order book fetch (public endpoint)...');
            const orderBook = await bybit.getOrderBook();
            logger_1.logger.info(`Successfully fetched order book with ${orderBook.bids.length} bids and ${orderBook.asks.length} asks`);
            // Display some price levels
            if (orderBook.bids.length > 0) {
                logger_1.logger.info(`Top 3 bid prices: ${orderBook.bids.slice(0, 3).map(bid => bid.price.toString()).join(', ')}`);
            }
            if (orderBook.asks.length > 0) {
                logger_1.logger.info(`Top 3 ask prices: ${orderBook.asks.slice(0, 3).map(ask => ask.price.toString()).join(', ')}`);
            }
            logger_1.logger.info('✅ Bybit connector is working for public endpoints');
        }
        catch (error) {
            logger_1.logger.error(`Error testing Bybit public endpoints: ${error}`);
            logger_1.logger.warn('Continuing with Jupiter test despite Bybit errors');
        }
        // Test Jupiter connection
        logger_1.logger.info('Testing Jupiter connector...');
        try {
            const jupiter = new jupiter_1.JupiterConnector({
                rpcUrl: solanaRpcUrl,
                privateKey: solanaPrivateKey,
                slippageBps,
                manualRouting,
                routePriority,
                feeOptimizationLevel
            });
            // Test quote fetch
            try {
                const [baseToken, quoteToken] = tradingPair.split('/');
                logger_1.logger.info(`Testing quote fetch for ${baseToken} -> ${quoteToken}...`);
                // Use a small amount for testing
                const testAmount = new bignumber_js_1.default(0.01);
                const quote = await jupiter.getQuote(baseToken, quoteToken, testAmount, false);
                logger_1.logger.info(`Successfully fetched quote. Price: ${quote.price.toString()}`);
                logger_1.logger.info(`Quote details: In amount: ${quote.inAmount.toString()} ${baseToken}, Out amount: ${quote.outAmount.toString()} ${quoteToken}`);
                logger_1.logger.info(`Price impact: ${quote.priceImpactPct.toFixed(4)}%, Fee: ${quote.fee.toString()}`);
                if (quote.routeDetails) {
                    logger_1.logger.info(`Route details: ${quote.routeDetails}`);
                }
                logger_1.logger.info('✅ Jupiter connector is working properly');
            }
            catch (error) {
                logger_1.logger.error(`Error fetching Jupiter quote: ${error}`);
            }
        }
        catch (error) {
            logger_1.logger.error(`Error initializing Jupiter connector: ${error}`);
        }
        logger_1.logger.info('Connection test completed');
    }
    catch (error) {
        logger_1.logger.error(`Error in connection test: ${error}`);
        process.exit(1);
    }
}
// Run the test
testConnections().catch(err => {
    logger_1.logger.error(`Unhandled error in connection test: ${err}`);
    process.exit(1);
});
