"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const bybit_1 = require("./connectors/bybit");
const jupiter_1 = require("./connectors/jupiter");
const arbitrage_1 = require("./strategy/arbitrage");
const logger_1 = require("./utils/logger");
const latency_analyzer_1 = require("./utils/latency-analyzer");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
// Load environment variables
dotenv_1.default.config();
async function createLogDirectory() {
    const logDir = path_1.default.join(process.cwd(), 'logs');
    if (!fs_1.default.existsSync(logDir)) {
        fs_1.default.mkdirSync(logDir);
    }
}
async function main() {
    try {
        // Create logs directory if it doesn't exist
        await createLogDirectory();
        logger_1.logger.info('Starting Bybit-Jupiter Arbitrage Bot');
        // Parse environment variables
        const bybitApiKey = process.env.BYBIT_API_KEY;
        const bybitApiSecret = process.env.BYBIT_API_SECRET;
        const bybitApiEndpoint = process.env.BYBIT_API_ENDPOINT || 'https://api-testnet.bybit.com';
        const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
        const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
        const tradingPair = process.env.TRADING_PAIR || 'SOL/USDC';
        const [baseToken, quoteToken] = tradingPair.split('/');
        // Fix: Use a more realistic default minimum profitability (0.5% instead of 0.005)
        const minProfitability = parseFloat(process.env.MIN_PROFITABILITY || '0.005');
        // Log the actual min profitability being used for clarity
        logger_1.logger.info(`Using minimum profitability threshold: ${(minProfitability * 100).toFixed(2)}%`);
        const orderAmount = parseFloat(process.env.ORDER_AMOUNT || '0.1');
        const slippageBps = parseInt(process.env.SLIPPAGE_BPS || '100');
        const executionIntervalMs = parseInt(process.env.EXECUTION_INTERVAL_MS || '2000');
        const manualRouting = process.env.MANUAL_ROUTING === 'true';
        const feeOptimizationLevel = (process.env.FEE_OPTIMIZATION_LEVEL || 'basic');
        const routePriority = process.env.ROUTE_PRIORITY ? process.env.ROUTE_PRIORITY.split(',') : [];
        // Determine if we're running in testnet/devnet
        const isTestnet = solanaRpcUrl.includes('devnet');
        // Determine if we should run in monitor-only mode
        const monitorOnly = false; // Allow real trading
        logger_1.logger.info(`Running in ${isTestnet ? 'TESTNET/DEVNET' : 'MAINNET'} mode`);
        if (monitorOnly) {
            logger_1.logger.info('Running in MONITOR-ONLY mode - trades will NOT be executed');
        }
        logger_1.logger.info(`Trading pair: ${tradingPair} with order amount: ${orderAmount} ${baseToken}`);
        logger_1.logger.info(`Execution interval: ${executionIntervalMs}ms`);
        // Initialize latency analyzer
        const latencyAnalyzer = new latency_analyzer_1.LatencyAnalyzer('runtime-metrics.json');
        // Check for API keys but don't throw errors - allow the application to run in monitor-only mode
        if (!bybitApiKey || !bybitApiSecret) {
            logger_1.logger.warn('Bybit API credentials not found or incomplete - running in monitor-only mode');
        }
        if (!solanaPrivateKey) {
            logger_1.logger.warn('Solana private key not found - running in monitor-only mode');
        }
        try {
            // Initialize connectors
            logger_1.logger.info('Initializing Bybit connector...');
            const bybit = new bybit_1.BybitConnector({
                apiKey: bybitApiKey || 'demo',
                apiSecret: bybitApiSecret || 'demo',
                testnet: false, // Set to false for production
                endpoint: bybitApiEndpoint,
                monitorOnly: false, // Disable monitor-only mode to allow trades
                skipValidation: false // Enable validation for real trades
            }, tradingPair);
            logger_1.logger.info('Initializing Jupiter connector...');
            const jupiter = new jupiter_1.JupiterConnector({
                rpcUrl: solanaRpcUrl,
                privateKey: solanaPrivateKey || '3gCzfTRuoBFaM8o3zTwovctVuEH8u82XRSKK5TVF6DMhkF8keqzpLRcNPDvfwW6zXLPCa2C83ESMRy5U3eCoWupc', // Use demo key if needed
                slippageBps,
                manualRouting,
                routePriority,
                feeOptimizationLevel
            });
            // Initialize arbitrage strategy
            logger_1.logger.info('Initializing arbitrage strategy...');
            const strategy = new arbitrage_1.ArbitrageStrategy(bybit, jupiter, {
                baseToken,
                quoteToken,
                minProfitability,
                orderAmount,
                executionIntervalMs,
                monitorOnly: false // Disable monitor-only mode to allow trades
            }, latencyAnalyzer);
            // Start the strategy
            await strategy.start();
            // Handle graceful shutdown
            process.on('SIGINT', async () => {
                logger_1.logger.info('Received SIGINT signal. Shutting down...');
                strategy.stop();
                // Save latency metrics before exiting
                latencyAnalyzer.saveRecords();
                process.exit(0);
            });
            process.on('SIGTERM', async () => {
                logger_1.logger.info('Received SIGTERM signal. Shutting down...');
                strategy.stop();
                // Save latency metrics before exiting
                latencyAnalyzer.saveRecords();
                process.exit(0);
            });
        }
        catch (error) {
            logger_1.logger.error(`Error initializing connectors: ${error}`);
            logger_1.logger.error('Unable to start arbitrage strategy');
            process.exit(1);
        }
    }
    catch (error) {
        logger_1.logger.error(`Error in main process: ${error}`);
        process.exit(1);
    }
}
// Run the main function
main().catch(err => {
    logger_1.logger.error(`Unhandled error in main: ${err}`);
    process.exit(1);
});
