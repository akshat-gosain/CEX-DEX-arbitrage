import dotenv from 'dotenv';
import { RestClientV5 } from 'bybit-api';
import { logger } from './utils/logger';

// Load environment variables
dotenv.config();

async function main() {
  try {
    logger.info('Testing Bybit API connection...');
    
    // Parse environment variables
    const bybitApiKey = process.env.BYBIT_API_KEY;
    const bybitApiSecret = process.env.BYBIT_API_SECRET;
    const bybitApiEndpoint = process.env.BYBIT_API_ENDPOINT || 'https://api-testnet.bybit.com';
    
    if (!bybitApiKey || !bybitApiSecret) {
      throw new Error('Bybit API credentials not found in environment variables');
    }
    
    logger.info(`Using Bybit endpoint: ${bybitApiEndpoint}`);
    logger.info(`API Key: ${bybitApiKey}`);
    logger.info(`API Secret: ${bybitApiSecret.substring(0, 5)}...`);
    
    // Initialize Bybit client
    const bybit = new RestClientV5({
      key: bybitApiKey,
      secret: bybitApiSecret,
      testnet: true,
      baseUrl: bybitApiEndpoint
    });
    
    // Test market data first (doesn't require authentication)
    logger.info('\nGetting SOL/USDC market data...');
    const tickerResponse = await bybit.getTickers({
      category: 'spot',
      symbol: 'SOLUSDC'
    });
    
    if (tickerResponse.retCode !== 0) {
      logger.error(`Failed to get ticker data: ${tickerResponse.retMsg}`);
    } else {
      logger.info('Market data:');
      logger.info(JSON.stringify(tickerResponse.result.list[0], null, 2));
      
      // Display key price information
      const ticker = tickerResponse.result.list[0];
      logger.info(`Current SOL/USDC price: ${ticker.lastPrice} (24h volume: ${ticker.volume24h})`);
    }
    
    // Test account connection
    logger.info('\nGetting account info...');
    const accountInfo = await bybit.getWalletBalance({
      accountType: 'UNIFIED'
    });
    
    if (accountInfo.retCode !== 0) {
      logger.error(`Failed to get Bybit account info: ${accountInfo.retMsg}`);
    } else {
      logger.info('Bybit API connection successful!');
      logger.info(`Account info: ${JSON.stringify(accountInfo.result, null, 2)}`);
      
      // Check balances
      if (accountInfo.result && accountInfo.result.list && accountInfo.result.list.length > 0) {
        const coinList = accountInfo.result.list[0].coin;
        
        logger.info('Available balances:');
        coinList.forEach((coin: any) => {
          logger.info(`${coin.coin}: ${coin.free} (free), ${coin.locked} (locked), ${coin.walletBalance} (total)`);
        });
      }
    }
    
  } catch (error) {
    logger.error(`Error testing Bybit API: ${error}`);
    process.exit(1);
  }
}

// Run the main function
main().catch(err => {
  logger.error(`Unhandled error: ${err}`);
  process.exit(1);
}); 