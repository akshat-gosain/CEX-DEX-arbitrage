import dotenv from 'dotenv';
import { JupiterConnector } from './connectors/jupiter';
import { logger } from './utils/logger';
import BigNumber from 'bignumber.js';

// Load environment variables
dotenv.config();

async function main() {
  try {
    logger.info('Swapping SOL to USDC using Jupiter...');
    
    // Parse environment variables
    const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
    
    if (!solanaPrivateKey) {
      throw new Error('Solana private key not found in environment variables');
    }
    
    // Parameters for the swap
    const slippageBps = 100; // 1%
    const manualRouting = true;
    const feeOptimizationLevel = 'basic';
    const amountToSwap = 0.5; // Swap 0.5 SOL
    
    // Sol and USDC token mints
    const SOL_MINT = 'So11111111111111111111111111111111111111112';
    const USDC_MINT = 'CpMah17kQEL2wqyMKt3mZBdTnZbkbfx4nqmQMFDP5vwp'; // Jupiter-supported USDC for devnet
    
    logger.info(`Initializing Jupiter connector...`);
    
    // Initialize Jupiter connector
    const jupiter = new JupiterConnector({
      rpcUrl: solanaRpcUrl,
      privateKey: solanaPrivateKey,
      slippageBps,
      manualRouting,
      feeOptimizationLevel
    });
    
    // Get quote for swapping SOL to USDC
    logger.info(`Getting quote for swapping ${amountToSwap} SOL to USDC...`);
    
    const inputToken = 'SOL';
    const outputToken = 'USDC';
    const amount = new BigNumber(amountToSwap);
    
    const quote = await jupiter.getQuote(inputToken, outputToken, amount, false);
    
    logger.info(`Quote received: ${amount.toString()} SOL = ${quote.outAmount.toString()} USDC`);
    logger.info(`Price: 1 SOL = ${quote.outAmount.div(amount).toString()} USDC`);
    logger.info(`Fee: ${quote.fee.toString()} SOL`);
    logger.info(`Price impact: ${quote.priceImpactPct.toFixed(4)}%`);
    
    if (quote.routeDetails) {
      logger.info(`Route: ${quote.routeDetails}`);
    }
    
    // Confirm with user
    logger.info('\nReady to execute the swap?');
    logger.info('Press Ctrl+C to cancel or wait 5 seconds to proceed...');
    
    // Wait for 5 seconds before executing
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    // Execute the swap
    logger.info('Executing swap...');
    const txSignature = await jupiter.executeSwap(inputToken, outputToken, amount);
    
    logger.info(`✅ Swap executed successfully! Transaction: ${txSignature}`);
    logger.info(`View on Solana Explorer: https://explorer.solana.com/tx/${txSignature}?cluster=devnet`);
    
  } catch (error) {
    logger.error(`Error swapping SOL to USDC: ${error}`);
    process.exit(1);
  }
}

// Run the main function
main().catch(err => {
  logger.error(`Unhandled error: ${err}`);
  process.exit(1);
}); 