"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const jupiter_1 = require("./connectors/jupiter");
const bignumber_js_1 = __importDefault(require("bignumber.js"));
// Load environment variables
dotenv_1.default.config();
async function main() {
    try {
        console.log('JUPITER ROUTING COMPARISON: DEFAULT VS MANUAL');
        console.log('---------------------------------------------');
        // Disable mock mode for real testing
        process.env.MOCK_JUPITER_QUOTES = 'false';
        // Parse environment variables
        const solanaRpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
        const solanaPrivateKey = process.env.PHANTOM_PRIVATE_KEY || process.env.SOLANA_PRIVATE_KEY || '';
        const tradingPair = 'SOL/USDC';
        const slippageBps = 100; // 1% slippage
        if (!solanaPrivateKey) {
            console.error('Error: Solana private key not found in environment variables');
            return;
        }
        console.log('Initializing Jupiter connectors...');
        const jupiterDefault = new jupiter_1.JupiterConnector({
            rpcUrl: solanaRpcUrl,
            privateKey: solanaPrivateKey,
            slippageBps,
            manualRouting: false, // Use default routing (with 0.1% fee)
            feeOptimizationLevel: 'none'
        });
        const jupiterManual = new jupiter_1.JupiterConnector({
            rpcUrl: solanaRpcUrl,
            privateKey: solanaPrivateKey,
            slippageBps,
            manualRouting: true, // Use manual routing (avoid 0.1% fee)
            feeOptimizationLevel: 'basic'
        });
        // Run test with a single amount
        const amount = 0.5; // 0.5 SOL
        const [baseToken, quoteToken] = tradingPair.split('/');
        console.log(`\nFetching quotes for ${amount} ${baseToken}...`);
        try {
            // Get quote with default routing
            const defaultQuote = await jupiterDefault.getQuote(baseToken, quoteToken, new bignumber_js_1.default(amount), false);
            // Get quote with manual routing
            const manualQuote = await jupiterManual.getQuote(baseToken, quoteToken, new bignumber_js_1.default(amount), false);
            // Calculate standard 0.1% fee for comparison
            const standardFee = new bignumber_js_1.default(amount).times(0.001);
            // Calculate fee savings
            const feeSavings = standardFee.minus(manualQuote.fee);
            const feeSavingsPercentage = feeSavings.div(standardFee).times(100);
            // Compare output amounts
            const defaultOutput = defaultQuote.outAmount;
            const manualOutput = manualQuote.outAmount;
            // Calculate net amount after fees
            const defaultNetOutput = defaultOutput.minus(defaultQuote.fee.times(defaultQuote.price));
            const manualNetOutput = manualOutput.minus(manualQuote.fee.times(manualQuote.price));
            // Calculate which is better overall (after fees)
            const difference = manualNetOutput.minus(defaultNetOutput);
            const differencePercentage = difference.div(defaultNetOutput).times(100);
            console.log('\n----- DEFAULT ROUTING -----');
            console.log(`Price: ${defaultQuote.price.toFixed(2)} ${quoteToken}`);
            console.log(`Fee: ${defaultQuote.fee.toFixed(6)} ${baseToken}`);
            console.log(`Output: ${defaultOutput.toFixed(2)} ${quoteToken}`);
            console.log(`Net after fees: ${defaultNetOutput.toFixed(2)} ${quoteToken}`);
            console.log('\n----- MANUAL ROUTING -----');
            console.log(`Price: ${manualQuote.price.toFixed(2)} ${quoteToken}`);
            console.log(`Fee: ${manualQuote.fee.toFixed(6)} ${baseToken}`);
            console.log(`Output: ${manualOutput.toFixed(2)} ${quoteToken}`);
            console.log(`Net after fees: ${manualNetOutput.toFixed(2)} ${quoteToken}`);
            // Display routing information if available
            console.log('\n----- ROUTES -----');
            console.log(`Default route: ${defaultQuote.routeDetails || 'Not available'}`);
            console.log(`Manual route: ${manualQuote.routeDetails || 'Not available'}`);
            console.log('\n----- ANALYSIS -----');
            console.log(`Fee savings: ${feeSavings.toFixed(6)} ${baseToken} (${feeSavingsPercentage.toFixed(2)}%)`);
            console.log(`Net benefit: ${difference.toFixed(4)} ${quoteToken} (${differencePercentage.toFixed(4)}%)`);
            if (difference.isGreaterThan(0)) {
                console.log('RESULT: Manual routing is BETTER');
            }
            else {
                console.log('RESULT: Default routing is better');
            }
        }
        catch (error) {
            console.error(`Error: ${error}`);
        }
    }
    catch (error) {
        console.error(`Error: ${error}`);
    }
}
// Run the main function
main().catch(err => {
    console.error(`Error: ${err}`);
});
