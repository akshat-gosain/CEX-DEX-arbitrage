import dotenv from 'dotenv';
import { 
  Connection, 
  Keypair, 
  PublicKey, 
  Transaction, 
  sendAndConfirmTransaction, 
  SystemProgram 
} from '@solana/web3.js';
import { 
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddress, 
  createMintToInstruction,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getOrCreateAssociatedTokenAccount
} from '@solana/spl-token';
import bs58 from 'bs58';
import { logger } from './utils/logger';

// Load environment variables
dotenv.config();

async function main() {
  try {
    logger.info('Setting up USDC token account on Solana devnet...');
    
    const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
    
    if (!solanaPrivateKey) {
      throw new Error('Solana private key not found in environment variables');
    }
    
    // Create a Solana connection
    const connection = new Connection(solanaRpcUrl, 'confirmed');
    
    // Convert private key to keypair
    const privateKeyBytes = bs58.decode(solanaPrivateKey);
    const wallet = Keypair.fromSecretKey(privateKeyBytes);
    const publicKey = wallet.publicKey;
    
    logger.info(`Solana wallet address: ${publicKey.toString()}`);
    
    // Get initial SOL balance
    const solBalance = await connection.getBalance(publicKey);
    logger.info(`SOL balance: ${solBalance / 1e9} SOL`);
    
    if (solBalance < 0.05 * 1e9) {
      logger.error('Not enough SOL for transaction fees. Please request SOL from the faucet first.');
      return;
    }
    
    // Use the USDC mint on devnet
    // Note: This is NOT the real USDC mint on mainnet, but a devnet substitute
    const usdcMint = new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
    
    logger.info(`Creating token account for USDC (mint: ${usdcMint.toString()})...`);
    
    // Create or get associated token account for user
    const tokenAccount = await getOrCreateAssociatedTokenAccount(
      connection,
      wallet,
      usdcMint,
      publicKey
    );
    
    logger.info(`Token account created: ${tokenAccount.address.toString()}`);
    
    // Check token balance
    const tokenBalance = await connection.getTokenAccountBalance(tokenAccount.address);
    logger.info(`Current USDC balance: ${tokenBalance.value.uiAmount}`);
    
    logger.info('✅ USDC token account setup complete');
    logger.info(`Note: This account is ready to receive USDC on devnet.`);
    logger.info('To get USDC on devnet, you would need to swap some of your SOL for USDC using Jupiter.');
    
  } catch (error) {
    logger.error(`Error setting up USDC account: ${error}`);
    process.exit(1);
  }
}

// Run the main function
main().catch(err => {
  logger.error(`Unhandled error: ${err}`);
  process.exit(1);
}); 