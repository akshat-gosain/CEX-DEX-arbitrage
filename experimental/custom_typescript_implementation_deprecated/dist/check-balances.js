"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const web3_js_1 = require("@solana/web3.js");
const bybit_api_1 = require("bybit-api");
const bs58_1 = __importDefault(require("bs58"));
const logger_1 = require("./utils/logger");
// Load environment variables
dotenv_1.default.config();
async function main() {
    try {
        logger_1.logger.info('Checking account balances for arbitrage trading...');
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
        logger_1.logger.info('Checking Bybit testnet balance...');
        const bybit = new bybit_api_1.RestClientV5({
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
                logger_1.logger.error(`Failed to get Bybit balance: ${accountInfo.retMsg}`);
            }
            else {
                logger_1.logger.info(`Bybit account connected successfully!`);
                // Print out all balances
                if (accountInfo.result && accountInfo.result.list && accountInfo.result.list.length > 0) {
                    const coinList = accountInfo.result.list[0].coin;
                    logger_1.logger.info(`===== Bybit Testnet Balances =====`);
                    coinList.forEach((coin) => {
                        if (parseFloat(coin.free) > 0 || parseFloat(coin.locked) > 0) {
                            logger_1.logger.info(`${coin.coin}: Free=${coin.free}, Locked=${coin.locked}, Total=${coin.walletBalance}`);
                        }
                    });
                    // Check if we have SOL and USDC specifically
                    const sol = coinList.find((coin) => coin.coin === 'SOL');
                    const usdc = coinList.find((coin) => coin.coin === 'USDC');
                    if (sol) {
                        logger_1.logger.info(`SOL balance: ${sol.free} (free) + ${sol.locked} (locked) = ${sol.walletBalance} (total)`);
                    }
                    else {
                        logger_1.logger.warn('No SOL found in Bybit account');
                    }
                    if (usdc) {
                        logger_1.logger.info(`USDC balance: ${usdc.free} (free) + ${usdc.locked} (locked) = ${usdc.walletBalance} (total)`);
                    }
                    else {
                        logger_1.logger.warn('No USDC found in Bybit account');
                    }
                }
                else {
                    logger_1.logger.warn('No account data found in Bybit response');
                }
            }
        }
        catch (error) {
            logger_1.logger.error(`Error checking Bybit balance: ${error}`);
        }
        // ======= Check Solana Balance =======
        logger_1.logger.info('\nChecking Solana devnet balance...');
        try {
            // Create a Solana connection
            const connection = new web3_js_1.Connection(solanaRpcUrl, 'confirmed');
            // Convert private key to keypair
            const privateKeyBytes = bs58_1.default.decode(solanaPrivateKey);
            const keypair = web3_js_1.Keypair.fromSecretKey(privateKeyBytes);
            const publicKey = keypair.publicKey;
            logger_1.logger.info(`Solana wallet address: ${publicKey.toString()}`);
            // Get SOL balance
            const solBalance = await connection.getBalance(publicKey);
            logger_1.logger.info(`SOL balance: ${solBalance / 1e9} SOL`);
            // Find USDC token account
            // The correct USDC mint address for devnet
            const usdcMint = new web3_js_1.PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
            // Get token accounts owned by this address
            const tokenAccounts = await connection.getParsedTokenAccountsByOwner(publicKey, { mint: usdcMint });
            if (tokenAccounts.value.length > 0) {
                // Extract token balances
                for (const account of tokenAccounts.value) {
                    const parsedInfo = account.account.data.parsed.info;
                    const mintAddress = parsedInfo.mint;
                    const tokenBalance = parsedInfo.tokenAmount.uiAmount;
                    logger_1.logger.info(`Token balance: ${tokenBalance} USDC (mint: ${mintAddress})`);
                }
            }
            else {
                logger_1.logger.warn('No USDC token account found. You might need to create one first.');
            }
            // Provide overall assessment
            if (solBalance > 0) {
                logger_1.logger.info('✅ You have SOL in your wallet for transaction fees');
            }
            else {
                logger_1.logger.error('❌ No SOL found in wallet. You need SOL for transaction fees.');
                logger_1.logger.info('To get devnet SOL, use a faucet: https://faucet.solana.com/');
            }
        }
        catch (error) {
            logger_1.logger.error(`Error checking Solana balance: ${error}`);
        }
    }
    catch (error) {
        logger_1.logger.error(`Error in balance check: ${error}`);
        process.exit(1);
    }
}
// Run the main function
main().catch(err => {
    logger_1.logger.error(`Unhandled error: ${err}`);
    process.exit(1);
});
