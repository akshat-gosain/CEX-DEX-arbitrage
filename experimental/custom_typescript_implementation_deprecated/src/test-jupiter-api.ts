import dotenv from 'dotenv';
import { JupiterConnector } from './connectors/jupiter';
import { logger } from './utils/logger';
import BigNumber from 'bignumber.js';
import axios from 'axios';

// Load environment variables
dotenv.config();

async function main() {
  try {
    logger.info('Testing Jupiter API connection on Solana devnet...');
    
    // Parse environment variables
    const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
    
    if (!solanaPrivateKey) {
      throw new Error('Solana private key not found in environment variables');
    }
    
    // Parameters for testing
    const slippageBps = 100; // 1%
    const manualRouting = true;
    const feeOptimizationLevel = 'basic';
    
    // Force MOCK_JUPITER_QUOTES to false for testing the real API
    process.env.MOCK_JUPITER_QUOTES = 'false';
    
    logger.info(`Connecting to Solana RPC: ${solanaRpcUrl}`);
    logger.info(`Using MOCK_JUPITER_QUOTES: ${process.env.MOCK_JUPITER_QUOTES}`);
    logger.info(`Using private key: ${solanaPrivateKey.substring(0, 8)}...`);
    
    // First, try a direct API call to Jupiter to test the API connection
    await testDirectJupiterApi();
    
    // Now test using our connector
    logger.info('\nTesting with JupiterConnector:');
    
    // Initialize Jupiter connector
    const jupiter = new JupiterConnector({
      rpcUrl: solanaRpcUrl,
      privateKey: solanaPrivateKey,
      slippageBps,
      manualRouting,
      feeOptimizationLevel
    });
    
    // Test SOL to USDC quote
    logger.info('Testing SOL to USDC quote...');
    const solToUsdc = await testQuote(jupiter, 'SOL', 'USDC', 0.1);
    
    // Test USDC to SOL quote
    logger.info('\nTesting USDC to SOL quote...');
    const usdcToSol = await testQuote(jupiter, 'USDC', 'SOL', 15);
    
    logger.info('Jupiter API test completed');
    
  } catch (error) {
    logger.error(`Error testing Jupiter API: ${error}`);
    process.exit(1);
  }
}

async function testDirectJupiterApi() {
  logger.info('Testing direct Jupiter API call');
  
  try {
    const API_URL = 'https://quote-api.jup.ag/v6/quote';
    
    // Use the correct token mints for devnet
    const SOL_MINT = 'So11111111111111111111111111111111111111112';
    const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'; // Jupiter-supported USDC on devnet
    
    logger.info(`Using SOL mint: ${SOL_MINT}`);
    logger.info(`Using USDC mint: ${USDC_MINT}`);
    
    // Request parameters
    const params = {
      inputMint: SOL_MINT,
      outputMint: USDC_MINT,
      amount: 100000000, // 0.1 SOL in lamports
      slippageBps: 100,
      onlyDirectRoutes: true,
      asLegacyTransaction: true,
      maxAccounts: 8
    };
    
    logger.info(`Direct API request: ${JSON.stringify(params)}`);
    
    // Make direct API call to Jupiter
    const response = await axios.get(API_URL, { params });
    
    logger.info('Direct API call successful!');
    logger.info(`Response status: ${response.status}`);
    logger.info(`Quote data: ${JSON.stringify(response.data)}`);
    
    // Calculate price
    const inAmount = new BigNumber(response.data.inAmount).div(1e9); // SOL has 9 decimals
    const outAmount = new BigNumber(response.data.outAmount).div(1e6); // USDC has 6 decimals
    const price = outAmount.div(inAmount);
    
    logger.info(`Direct API price: 1 SOL = ${price.toFixed(6)} USDC`);
    return true;
  } catch (error: any) {
    logger.error(`Direct Jupiter API error: ${error.message}`);
    
    if (error.response) {
      logger.error(`API status: ${error.response.status}`);
      logger.error(`API error details: ${JSON.stringify(error.response.data || {})}`);
    }
    
    return false;
  }
}

async function testQuote(
  jupiter: JupiterConnector,
  inputToken: string,
  outputToken: string,
  amount: number
) {
  try {
    logger.info(`Getting quote for ${amount} ${inputToken} to ${outputToken}...`);
    
    const quote = await jupiter.getQuote(
      inputToken,
      outputToken,
      new BigNumber(amount),
      false
    );
    
    logger.info(`Quote received: ${quote.inAmount.toString()} ${inputToken} = ${quote.outAmount.toString()} ${outputToken}`);
    logger.info(`Price: 1 ${inputToken} = ${quote.outAmount.div(quote.inAmount).toString()} ${outputToken}`);
    logger.info(`Fee: ${quote.fee.toString()} ${inputToken}`);
    logger.info(`Price impact: ${quote.priceImpactPct.toFixed(4)}%`);
    
    if (quote.routeDetails) {
      logger.info(`Route: ${quote.routeDetails}`);
    }
    
    return quote;
  } catch (error) {
    logger.error(`Error getting ${inputToken} to ${outputToken} quote: ${error}`);
    return null;
  }
}

// Run the main function
main().catch(err => {
  logger.error(`Unhandled error: ${err}`);
  process.exit(1);
}); 