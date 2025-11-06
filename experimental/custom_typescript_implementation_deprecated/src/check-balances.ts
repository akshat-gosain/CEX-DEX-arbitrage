import dotenv from 'dotenv';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { RestClientV5 } from 'bybit-api';
import bs58 from 'bs58';
import { logger } from './utils/logger';

// Load environment variables
dotenv.config();

async function main() {
  try {
    logger.info('Checking account balances for arbitrage trading...');
    
    // Parse environment variables
    const bybitApiKey = process.env.BYBIT_API_KEY;
    const bybitApiSecret = process.env.BYBIT_API_SECRET;
    const bybitApiEndpoint = process.env.BYBIT_API_ENDPOINT || 'https://api-testnet.bybit.com';
    const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
    
    if (!bybitApiKey || !bybitApiSecret) {
      throw new Error('Bybit API credentials not found in environment variables');
    }
    
    if (!solanaPrivateKey) {
      throw new Error('Solana private key not found in environment variables');
    }
    
    // ======= Check Bybit Balance =======
    logger.info('Checking Bybit testnet balance...');
    
    const bybit = new RestClientV5({
      key: bybitApiKey,
      secret: bybitApiSecret,
      testnet: true,
      baseUrl: bybitApiEndpoint
    });
    
    try {
      const accountInfo = await bybit.getWalletBalance({
        accountType: 'UNIFIED'
      });
      
      if (accountInfo.retCode !== 0) {
        logger.error(`Failed to get Bybit balance: ${accountInfo.retMsg}`);
      } else {
        logger.info(`Bybit account connected successfully!`);
        
        // Print out all balances
        if (accountInfo.result && accountInfo.result.list && accountInfo.result.list.length > 0) {
          const coinList = accountInfo.result.list[0].coin;
          
          logger.info(`===== Bybit Testnet Balances =====`);
          coinList.forEach((coin: any) => {
            if (parseFloat(coin.free) > 0 || parseFloat(coin.locked) > 0) {
              logger.info(`${coin.coin}: Free=${coin.free}, Locked=${coin.locked}, Total=${coin.walletBalance}`);
            }
          });
          
          // Check if we have SOL and USDC specifically
          const sol = coinList.find((coin: any) => coin.coin === 'SOL');
          const usdc = coinList.find((coin: any) => coin.coin === 'USDC');
          
          if (sol) {
            logger.info(`SOL balance: ${sol.free} (free) + ${sol.locked} (locked) = ${sol.walletBalance} (total)`);
          } else {
            logger.warn('No SOL found in Bybit account');
          }
          
          if (usdc) {
            logger.info(`USDC balance: ${usdc.free} (free) + ${usdc.locked} (locked) = ${usdc.walletBalance} (total)`);
          } else {
            logger.warn('No USDC found in Bybit account');
          }
        } else {
          logger.warn('No account data found in Bybit response');
        }
      }
    } catch (error) {
      logger.error(`Error checking Bybit balance: ${error}`);
    }
    
    // ======= Check Solana Balance =======
    logger.info('\nChecking Solana devnet balance...');
    
    try {
      // Create a Solana connection
      const connection = new Connection(solanaRpcUrl, 'confirmed');
      
      // Convert private key to keypair
      const privateKeyBytes = bs58.decode(solanaPrivateKey);
      const keypair = Keypair.fromSecretKey(privateKeyBytes);
      const publicKey = keypair.publicKey;
      
      logger.info(`Solana wallet address: ${publicKey.toString()}`);
      
      // Get SOL balance
      const solBalance = await connection.getBalance(publicKey);
      logger.info(`SOL balance: ${solBalance / 1e9} SOL`);
      
      // Find USDC token account
      // The correct USDC mint address for devnet
      const usdcMint = new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
      
      // Get token accounts owned by this address
      const tokenAccounts = await connection.getParsedTokenAccountsByOwner(
        publicKey, 
        { mint: usdcMint }
      );
      
      if (tokenAccounts.value.length > 0) {
        // Extract token balances
        for (const account of tokenAccounts.value) {
          const parsedInfo = account.account.data.parsed.info;
          const mintAddress = parsedInfo.mint;
          const tokenBalance = parsedInfo.tokenAmount.uiAmount;
          logger.info(`Token balance: ${tokenBalance} USDC (mint: ${mintAddress})`);
        }
      } else {
        logger.warn('No USDC token account found. You might need to create one first.');
      }
      
      // Provide overall assessment
      if (solBalance > 0) {
        logger.info('✅ You have SOL in your wallet for transaction fees');
      } else {
        logger.error('❌ No SOL found in wallet. You need SOL for transaction fees.');
        logger.info('To get devnet SOL, use a faucet: https://faucet.solana.com/');
      }
      
    } catch (error) {
      logger.error(`Error checking Solana balance: ${error}`);
    }
    
  } catch (error) {
    logger.error(`Error in balance check: ${error}`);
    process.exit(1);
  }
}

// Run the main function
main().catch(err => {
  logger.error(`Unhandled error: ${err}`);
  process.exit(1);
}); 