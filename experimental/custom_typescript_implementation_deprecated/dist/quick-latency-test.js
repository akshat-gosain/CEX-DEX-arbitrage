"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const bybit_1 = require("./connectors/bybit");
const jupiter_1 = require("./connectors/jupiter");
const bignumber_js_1 = __importDefault(require("bignumber.js"));
// Load environment variables
dotenv_1.default.config();
async function main() {
    try {
        console.log('============================================');
        console.log('🚀 QUICK LATENCY ANALYSIS DEMONSTRATION 🚀');
        console.log('============================================\n');
        // Parse environment variables
        const bybitApiKey = process.env.BYBIT_API_KEY || '';
        const bybitApiSecret = process.env.BYBIT_API_SECRET || '';
        const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
        const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY || '';
        const tradingPair = process.env.TRADING_PAIR || 'SOL/USDC';
        const slippageBps = parseInt(process.env.SLIPPAGE_BPS || '100');
        const manualRouting = process.env.MANUAL_ROUTING === 'true';
        const iterations = 5; // Small number for quick demonstration
        // Validate environment variables
        if (!bybitApiKey || !bybitApiSecret) {
            console.warn('⚠️ Warning: Bybit API credentials not found. Using test mode.');
        }
        if (!solanaPrivateKey) {
            console.warn('⚠️ Warning: Solana private key not found. Using test mode.');
        }
        // Initialize connectors
        console.log('Initializing connectors...');
        const bybit = new bybit_1.BybitConnector({
            apiKey: bybitApiKey,
            apiSecret: bybitApiSecret,
            testnet: true,
            skipValidation: true // Skip validation for quicker testing
        }, tradingPair);
        console.log('Enabling mock mode for faster Jupiter testing...');
        process.env.MOCK_JUPITER_QUOTES = 'true'; // Enable mock mode for quicker testing
        const jupiter = new jupiter_1.JupiterConnector({
            rpcUrl: solanaRpcUrl,
            privateKey: solanaPrivateKey,
            slippageBps,
            manualRouting
        });
        // Run the quick analysis
        console.log(`\nRunning latency test with ${iterations} iterations...`);
        const [baseToken, quoteToken] = tradingPair.split('/');
        const orderAmount = new bignumber_js_1.default(0.1); // Small amount for testing
        // Store the latency metrics
        const bybitLatencies = [];
        const jupiterLatencies = [];
        const sequentialLatencies = [];
        const parallelLatencies = [];
        // Benchmark tests
        for (let i = 0; i < iterations; i++) {
            console.log(`\nIteration ${i + 1}/${iterations}:`);
            // Test 1: Bybit orderbook fetch
            console.log('  Testing Bybit orderbook latency...');
            const bybitStart = Date.now();
            await bybit.getOrderBook();
            const bybitDuration = Date.now() - bybitStart;
            bybitLatencies.push(bybitDuration);
            console.log(`  ✅ Bybit orderbook fetch: ${bybitDuration}ms`);
            // Test 2: Jupiter quote fetch
            console.log('  Testing Jupiter quote latency...');
            const jupiterStart = Date.now();
            await jupiter.getQuote(baseToken, quoteToken, orderAmount, false);
            const jupiterDuration = Date.now() - jupiterStart;
            jupiterLatencies.push(jupiterDuration);
            console.log(`  ✅ Jupiter quote fetch: ${jupiterDuration}ms`);
            // Test 3: Sequential execution (current implementation)
            console.log('  Testing sequential execution latency...');
            const sequentialStart = Date.now();
            await bybit.getOrderBook();
            await jupiter.getQuote(baseToken, quoteToken, orderAmount, false);
            const sequentialDuration = Date.now() - sequentialStart;
            sequentialLatencies.push(sequentialDuration);
            console.log(`  ✅ Sequential execution: ${sequentialDuration}ms`);
            // Test 4: Parallel execution (potential optimization)
            console.log('  Testing parallel execution latency...');
            const parallelStart = Date.now();
            await Promise.all([
                bybit.getOrderBook(),
                jupiter.getQuote(baseToken, quoteToken, orderAmount, false)
            ]);
            const parallelDuration = Date.now() - parallelStart;
            parallelLatencies.push(parallelDuration);
            console.log(`  ✅ Parallel execution: ${parallelDuration}ms`);
        }
        // Calculate averages
        const avgBybit = bybitLatencies.reduce((sum, val) => sum + val, 0) / iterations;
        const avgJupiter = jupiterLatencies.reduce((sum, val) => sum + val, 0) / iterations;
        const avgSequential = sequentialLatencies.reduce((sum, val) => sum + val, 0) / iterations;
        const avgParallel = parallelLatencies.reduce((sum, val) => sum + val, 0) / iterations;
        // Calculate improvement percentage
        const improvementPercentage = ((avgSequential - avgParallel) / avgSequential) * 100;
        // Print summary report
        console.log('\n============================================');
        console.log('📊 LATENCY ANALYSIS SUMMARY');
        console.log('============================================');
        console.log(`\nComponent Latencies:`);
        console.log(`  Bybit Orderbook Fetch: ${avgBybit.toFixed(2)}ms`);
        console.log(`  Jupiter Quote Fetch: ${avgJupiter.toFixed(2)}ms`);
        console.log(`\nExecution Latencies:`);
        console.log(`  Sequential Execution: ${avgSequential.toFixed(2)}ms`);
        console.log(`  Parallel Execution: ${avgParallel.toFixed(2)}ms`);
        console.log(`  Improvement: ${improvementPercentage.toFixed(2)}%`);
        // Latency comparison with Python (using mock comparison data)
        const pythonBybitLatency = 300; // Example value, replace with actual Python measurements
        const pythonJupiterLatency = 350;
        const pythonTotalLatency = 750;
        console.log('\nComparison with Python Implementation:');
        console.log(`  Bybit Latency: ${avgBybit.toFixed(2)}ms vs ${pythonBybitLatency}ms (${((pythonBybitLatency - avgBybit) / pythonBybitLatency * 100).toFixed(2)}% improvement)`);
        console.log(`  Jupiter Latency: ${avgJupiter.toFixed(2)}ms vs ${pythonJupiterLatency}ms (${((pythonJupiterLatency - avgJupiter) / pythonJupiterLatency * 100).toFixed(2)}% improvement)`);
        console.log(`  Total Latency: ${avgParallel.toFixed(2)}ms vs ${pythonTotalLatency}ms (${((pythonTotalLatency - avgParallel) / pythonTotalLatency * 100).toFixed(2)}% improvement)`);
        console.log('\nLatency Optimization Recommendations:');
        console.log('  1. Implement WebSocket connection for Bybit orderbook updates');
        console.log('  2. Use parallel execution for price fetching');
        console.log('  3. Consider using a dedicated Solana RPC endpoint for lower latency');
        console.log('  4. Pre-compute price impact calculations for common order sizes');
        console.log('\n✅ Latency analysis complete!');
    }
    catch (error) {
        console.error(`Error in latency test: ${error}`);
    }
}
// Run the main function
main().catch(err => {
    console.error(`Unhandled error: ${err}`);
});
