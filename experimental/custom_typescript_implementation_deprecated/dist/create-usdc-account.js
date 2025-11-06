"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const web3_js_1 = require("@solana/web3.js");
const spl_token_1 = require("@solana/spl-token");
const bs58_1 = __importDefault(require("bs58"));
const logger_1 = require("./utils/logger");
// Load environment variables
dotenv_1.default.config();
async function main() {
    try {
        logger_1.logger.info('Setting up USDC token account on Solana devnet...');
        const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
        const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY;
        if (!solanaPrivateKey) {
            throw new Error('Solana private key not found in environment variables');
        }
        // Create a Solana connection
        const connection = new web3_js_1.Connection(solanaRpcUrl, 'confirmed');
        // Convert private key to keypair
        const privateKeyBytes = bs58_1.default.decode(solanaPrivateKey);
        const wallet = web3_js_1.Keypair.fromSecretKey(privateKeyBytes);
        const publicKey = wallet.publicKey;
        logger_1.logger.info(`Solana wallet address: ${publicKey.toString()}`);
        // Get initial SOL balance
        const solBalance = await connection.getBalance(publicKey);
        logger_1.logger.info(`SOL balance: ${solBalance / 1e9} SOL`);
        if (solBalance < 0.05 * 1e9) {
            logger_1.logger.error('Not enough SOL for transaction fees. Please request SOL from the faucet first.');
            return;
        }
        // Use the USDC mint on devnet
        // Note: This is NOT the real USDC mint on mainnet, but a devnet substitute
        const usdcMint = new web3_js_1.PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
        logger_1.logger.info(`Creating token account for USDC (mint: ${usdcMint.toString()})...`);
        // Create or get associated token account for user
        const tokenAccount = await (0, spl_token_1.getOrCreateAssociatedTokenAccount)(connection, wallet, usdcMint, publicKey);
        logger_1.logger.info(`Token account created: ${tokenAccount.address.toString()}`);
        // Check token balance
        const tokenBalance = await connection.getTokenAccountBalance(tokenAccount.address);
        logger_1.logger.info(`Current USDC balance: ${tokenBalance.value.uiAmount}`);
        logger_1.logger.info('✅ USDC token account setup complete');
        logger_1.logger.info(`Note: This account is ready to receive USDC on devnet.`);
        logger_1.logger.info('To get USDC on devnet, you would need to swap some of your SOL for USDC using Jupiter.');
    }
    catch (error) {
        logger_1.logger.error(`Error setting up USDC account: ${error}`);
        process.exit(1);
    }
}
// Run the main function
main().catch(err => {
    logger_1.logger.error(`Unhandled error: ${err}`);
    process.exit(1);
});
