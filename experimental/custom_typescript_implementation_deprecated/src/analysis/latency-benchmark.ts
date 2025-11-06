import dotenv from 'dotenv';
import { BybitConnector } from '../connectors/bybit';
import { JupiterConnector } from '../connectors/jupiter';
import { logger } from '../utils/logger';
import { LatencyAnalyzer } from '../utils/latency-analyzer';
import fs from 'fs';
import path from 'path';
import BigNumber from 'bignumber.js';

// Load environment variables
dotenv.config();

// Sample Python metrics for comparison
// These should be replaced with actual metrics from Python implementation
const PYTHON_METRICS = {
  'bybit_orderbook_fetch': {
    avg: 300,
    p95: 450
  },
  'jupiter_quote': {
    avg: 350,
    p95: 500
  },
  'total_detection': {
    avg: 650,
    p95: 900
  }
};

async function createOutputDirectory() {
  const analysisDir = path.join(process.cwd(), 'logs', 'analysis');
  if (!fs.existsSync(analysisDir)) {
    fs.mkdirSync(analysisDir, { recursive: true });
  }
  return analysisDir;
}

async function main() {
  try {
    // Create output directory
    const outputDir = await createOutputDirectory();
    logger.info('Starting latency benchmarks');
    
    // Parse environment variables
    const bybitApiKey = process.env.BYBIT_API_KEY;
    const bybitApiSecret = process.env.BYBIT_API_SECRET;
    const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
    const tradingPair = process.env.TRADING_PAIR || 'SOL/USDC';
    const slippageBps = parseInt(process.env.SLIPPAGE_BPS || '100');
    const manualRouting = process.env.MANUAL_ROUTING === 'true';
    const iterations = parseInt(process.env.BENCHMARK_ITERATIONS || '100');
    
    // Validate required environment variables
    if (!bybitApiKey || !bybitApiSecret) {
      throw new Error('Bybit API credentials not found in environment variables');
    }
    
    if (!solanaPrivateKey) {
      throw new Error('Solana private key not found in environment variables');
    }
    
    // Initialize latency analyzer
    const analyzer = new LatencyAnalyzer('benchmark-results.json');
    
    // Initialize connectors
    logger.info('Initializing Bybit connector...');
    const bybit = new BybitConnector(
      {
        apiKey: bybitApiKey,
        apiSecret: bybitApiSecret,
        testnet: true
      },
      tradingPair
    );
    
    logger.info('Initializing Jupiter connector...');
    const jupiter = new JupiterConnector({
      rpcUrl: solanaRpcUrl,
      privateKey: solanaPrivateKey,
      slippageBps,
      manualRouting
    });
    
    // Run the benchmark
    logger.info(`Running benchmark with ${iterations} iterations`);
    const [baseToken, quoteToken] = tradingPair.split('/');
    const orderAmount = new BigNumber(0.1); // Small amount for testing
    
    // Benchmark Bybit orderbook fetch
    logger.info('Benchmarking Bybit orderbook fetch...');
    for (let i = 0; i < iterations; i++) {
      const startTime = Date.now();
      try {
        const orderBook = await bybit.getOrderBook();
        analyzer.addRecord('bybit_orderbook_fetch', Date.now() - startTime, true);
      } catch (error) {
        analyzer.addRecord('bybit_orderbook_fetch', Date.now() - startTime, false, String(error));
      }
    }
    
    // Benchmark Jupiter quote
    logger.info('Benchmarking Jupiter quote fetch...');
    for (let i = 0; i < iterations; i++) {
      const startTime = Date.now();
      try {
        const quote = await jupiter.getQuote(baseToken, quoteToken, orderAmount, false);
        analyzer.addRecord('jupiter_quote', Date.now() - startTime, true);
      } catch (error) {
        analyzer.addRecord('jupiter_quote', Date.now() - startTime, false, String(error));
      }
    }
    
    // Benchmark full detection cycle
    logger.info('Benchmarking full detection cycle...');
    for (let i = 0; i < iterations; i++) {
      const startTime = Date.now();
      try {
        // Sequential fetching (the current implementation)
        const orderBook = await bybit.getOrderBook();
        const jupiterQuote = await jupiter.getQuote(baseToken, quoteToken, orderAmount, false);
        analyzer.addRecord('total_detection_sequential', Date.now() - startTime, true);
        
        // Parallel fetching (potential optimization)
        const parallelStart = Date.now();
        const [parallelOrderBook, parallelQuote] = await Promise.all([
          bybit.getOrderBook(),
          jupiter.getQuote(baseToken, quoteToken, orderAmount, false)
        ]);
        analyzer.addRecord('total_detection_parallel', Date.now() - parallelStart, true);
      } catch (error) {
        const duration = Date.now() - startTime;
        analyzer.addRecord('total_detection_sequential', duration, false, String(error));
        analyzer.addRecord('total_detection_parallel', duration, false, String(error));
      }
    }
    
    // Save results and generate report
    analyzer.saveRecords();
    
    // Compare with Python metrics
    const comparison = analyzer.compareWithPython(PYTHON_METRICS);
    fs.writeFileSync(
      path.join(outputDir, 'python-comparison.json'),
      JSON.stringify(comparison, null, 2)
    );
    
    logger.info('Benchmark completed. Results saved to logs/analysis/');
    
    // Print summary
    console.log('\nLATENCY BENCHMARK SUMMARY:');
    console.log('=========================');
    Object.entries(comparison).forEach(([operation, data]) => {
      console.log(`\n${operation}:`);
      console.log(`  TypeScript Avg: ${data.typescript.avg.toFixed(2)}ms`);
      console.log(`  Python Avg: ${data.python.avg.toFixed(2)}ms`);
      console.log(`  Improvement: ${data.improvement.avg.toFixed(2)}%`);
    });
    
  } catch (error) {
    logger.error(`Error in benchmark: ${error}`);
  }
}

// Run the main function
main().catch(err => {
  logger.error(`Unhandled error in benchmark: ${err}`);
}); 