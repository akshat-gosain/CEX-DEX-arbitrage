import dotenv from 'dotenv';
import { BybitConnector } from './connectors/bybit';
import { JupiterConnector } from './connectors/jupiter';
import { logger } from './utils/logger';
import fs from 'fs';
import path from 'path';
import BigNumber from 'bignumber.js';

// Load environment variables
dotenv.config();

async function createLogDirectory() {
  const logDir = path.join(process.cwd(), 'logs');
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir);
  }
}

async function testConnections() {
  try {
    // Create logs directory if it doesn't exist
    await createLogDirectory();
    
    logger.info('Starting connection test');
    
    // Parse environment variables
    const bybitApiKey = process.env.BYBIT_API_KEY;
    const bybitApiSecret = process.env.BYBIT_API_SECRET;
    const bybitApiEndpoint = process.env.BYBIT_API_ENDPOINT || 'https://api-testnet.bybit.com';
    const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
    const tradingPair = process.env.TRADING_PAIR || 'SOL/USDC';
    const slippageBps = parseInt(process.env.SLIPPAGE_BPS || '100');
    const manualRouting = process.env.MANUAL_ROUTING === 'true';
    const feeOptimizationLevel = (process.env.FEE_OPTIMIZATION_LEVEL || 'basic') as 'none' | 'basic' | 'aggressive';
    const routePriority = process.env.ROUTE_PRIORITY ? process.env.ROUTE_PRIORITY.split(',') : [];
    
    // Validate required environment variables
    if (!bybitApiKey || !bybitApiSecret) {
      throw new Error('Bybit API credentials not found in environment variables');
    }
    
    if (!solanaPrivateKey) {
      throw new Error('Solana private key not found in environment variables');
    }
    
    // Test Bybit connection with skipping validation for testing
    logger.info('Testing Bybit connector...');
    logger.info(`Using Bybit API endpoint: ${bybitApiEndpoint}`);
    
    // First test just the ticker endpoint without validation
    try {
      logger.info('Testing Bybit API endpoint with public endpoint...');
      
      // Set skipValidation to true to avoid API key errors during testing
      const bybit = new BybitConnector(
        {
          apiKey: bybitApiKey,
          apiSecret: bybitApiSecret,
          testnet: true,
          endpoint: bybitApiEndpoint,
          skipValidation: true
        },
        tradingPair
      );
      
      // Test ticker API which doesn't require authentication
      logger.info('Attempting to fetch ticker data (public endpoint)...');
      const tickerData = await bybit.getLatestPrice();
      logger.info(`Successfully fetched ticker data. Latest price: ${tickerData.toString()}`);
      
      // Test order book fetch 
      logger.info('Testing order book fetch (public endpoint)...');
      const orderBook = await bybit.getOrderBook();
      logger.info(`Successfully fetched order book with ${orderBook.bids.length} bids and ${orderBook.asks.length} asks`);
      
      // Display some price levels
      if (orderBook.bids.length > 0) {
        logger.info(`Top 3 bid prices: ${orderBook.bids.slice(0, 3).map(bid => bid.price.toString()).join(', ')}`);
      }
      
      if (orderBook.asks.length > 0) {
        logger.info(`Top 3 ask prices: ${orderBook.asks.slice(0, 3).map(ask => ask.price.toString()).join(', ')}`);
      }
      
      logger.info('✅ Bybit connector is working for public endpoints');
      
    } catch (error) {
      logger.error(`Error testing Bybit public endpoints: ${error}`);
      logger.warn('Continuing with Jupiter test despite Bybit errors');
    }
    
    // Test Jupiter connection
    logger.info('Testing Jupiter connector...');
    
    try {
      const jupiter = new JupiterConnector({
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
        logger.info(`Testing quote fetch for ${baseToken} -> ${quoteToken}...`);
        
        // Use a small amount for testing
        const testAmount = new BigNumber(0.01);
        const quote = await jupiter.getQuote(baseToken, quoteToken, testAmount, false);
        
        logger.info(`Successfully fetched quote. Price: ${quote.price.toString()}`);
        logger.info(`Quote details: In amount: ${quote.inAmount.toString()} ${baseToken}, Out amount: ${quote.outAmount.toString()} ${quoteToken}`);
        logger.info(`Price impact: ${quote.priceImpactPct.toFixed(4)}%, Fee: ${quote.fee.toString()}`);
        
        if (quote.routeDetails) {
          logger.info(`Route details: ${quote.routeDetails}`);
        }
        
        logger.info('✅ Jupiter connector is working properly');
      } catch (error) {
        logger.error(`Error fetching Jupiter quote: ${error}`);
      }
    } catch (error) {
      logger.error(`Error initializing Jupiter connector: ${error}`);
    }
    
    logger.info('Connection test completed');
  } catch (error) {
    logger.error(`Error in connection test: ${error}`);
    process.exit(1);
  }
}

// Run the test
testConnections().catch(err => {
  logger.error(`Unhandled error in connection test: ${err}`);
  process.exit(1);
}); 