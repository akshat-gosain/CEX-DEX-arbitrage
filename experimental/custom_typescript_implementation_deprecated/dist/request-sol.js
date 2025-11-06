"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const web3_js_1 = require("@solana/web3.js");
const bs58_1 = __importDefault(require("bs58"));
const logger_1 = require("./utils/logger");
// Load environment variables
dotenv_1.default.config();
async function main() {
    try {
        logger_1.logger.info('Requesting SOL from Solana devnet faucet...');
        const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
        const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
        if (!solanaPrivateKey) {
            throw new Error('Solana private key not found in environment variables');
        }
        // Create a Solana connection
        const connection = new web3_js_1.Connection(solanaRpcUrl, 'confirmed');
        // Convert private key to keypair
        const privateKeyBytes = bs58_1.default.decode(solanaPrivateKey);
        const keypair = web3_js_1.Keypair.fromSecretKey(privateKeyBytes);
        const publicKey = keypair.publicKey;
        logger_1.logger.info(`Solana wallet address: ${publicKey.toString()}`);
        // Get initial balance
        const initialBalance = await connection.getBalance(publicKey);
        logger_1.logger.info(`Initial SOL balance: ${initialBalance / web3_js_1.LAMPORTS_PER_SOL} SOL`);
        // Request airdrop from faucet
        logger_1.logger.info('Requesting 2 SOL from devnet faucet...');
        const airdropSignature = await connection.requestAirdrop(publicKey, 2 * web3_js_1.LAMPORTS_PER_SOL);
        // Wait for confirmation
        await connection.confirmTransaction(airdropSignature);
        logger_1.logger.info(`Airdrop transaction: ${airdropSignature}`);
        // Check new balance
        const newBalance = await connection.getBalance(publicKey);
        logger_1.logger.info(`New SOL balance: ${newBalance / web3_js_1.LAMPORTS_PER_SOL} SOL`);
        logger_1.logger.info(`Received ${(newBalance - initialBalance) / web3_js_1.LAMPORTS_PER_SOL} SOL from faucet`);
        // Check if we have enough SOL now
        if (newBalance > web3_js_1.LAMPORTS_PER_SOL) {
            logger_1.logger.info('✅ Successfully received SOL from faucet');
        }
        else {
            logger_1.logger.warn('⚠️ Received less SOL than expected from faucet');
        }
    }
    catch (error) {
        logger_1.logger.error(`Error requesting SOL: ${error}`);
        logger_1.logger.info(`\nAlternative options to get devnet SOL:`);
        logger_1.logger.info(`1. Use the official Solana faucet: https://faucet.solana.com/`);
        logger_1.logger.info(`2. Use the Solana CLI: solana airdrop 2 <WALLET_ADDRESS> --url devnet`);
        process.exit(1);
    }
}
// Run the main function
main().catch(err => {
    logger_1.logger.error(`Unhandled error: ${err}`);
    process.exit(1);
});
