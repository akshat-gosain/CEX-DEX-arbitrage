import dotenv from 'dotenv';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import axios from 'axios';
import { logger } from './utils/logger';

// Load environment variables
dotenv.config();

async function main() {
  try {
    logger.info('Requesting SOL from Solana devnet faucet...');
    
    const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
    
    if (!solanaPrivateKey) {
      throw new Error('Solana private key not found in environment variables');
    }
    
    // Create a Solana connection
    const connection = new Connection(solanaRpcUrl, 'confirmed');
    
    // Convert private key to keypair
    const privateKeyBytes = bs58.decode(solanaPrivateKey);
    const keypair = Keypair.fromSecretKey(privateKeyBytes);
    const publicKey = keypair.publicKey;
    
    logger.info(`Solana wallet address: ${publicKey.toString()}`);
    
    // Get initial balance
    const initialBalance = await connection.getBalance(publicKey);
    logger.info(`Initial SOL balance: ${initialBalance / LAMPORTS_PER_SOL} SOL`);
    
    // Request airdrop from faucet
    logger.info('Requesting 2 SOL from devnet faucet...');
    const airdropSignature = await connection.requestAirdrop(
      publicKey,
      2 * LAMPORTS_PER_SOL
    );
    
    // Wait for confirmation
    await connection.confirmTransaction(airdropSignature);
    logger.info(`Airdrop transaction: ${airdropSignature}`);
    
    // Check new balance
    const newBalance = await connection.getBalance(publicKey);
    logger.info(`New SOL balance: ${newBalance / LAMPORTS_PER_SOL} SOL`);
    logger.info(`Received ${(newBalance - initialBalance) / LAMPORTS_PER_SOL} SOL from faucet`);
    
    // Check if we have enough SOL now
    if (newBalance > LAMPORTS_PER_SOL) {
      logger.info('✅ Successfully received SOL from faucet');
    } else {
      logger.warn('⚠️ Received less SOL than expected from faucet');
    }
    
  } catch (error) {
    logger.error(`Error requesting SOL: ${error}`);
    
    logger.info(`\nAlternative options to get devnet SOL:`);
    logger.info(`1. Use the official Solana faucet: https://faucet.solana.com/`);
    logger.info(`2. Use the Solana CLI: solana airdrop 2 <WALLET_ADDRESS> --url devnet`);
    
    process.exit(1);
  }
}

// Run the main function
main().catch(err => {
  logger.error(`Unhandled error: ${err}`);
  process.exit(1);
}); 