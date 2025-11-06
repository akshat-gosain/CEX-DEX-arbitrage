"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = exports.performanceLogger = void 0;
const winston_1 = __importDefault(require("winston"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
// Create logs directory if it doesn't exist
const logsDir = path_1.default.join(process.cwd(), 'logs');
if (!fs_1.default.existsSync(logsDir)) {
    fs_1.default.mkdirSync(logsDir);
}
// Formatter for Jupiter API responses
function formatJupiterMessage(message) {
    // For price comparison logs, leave intact
    if (message.startsWith('Price comparison')) {
        return message;
    }
    // For Jupiter devnet API request logs
    if (message.includes('Devnet API request')) {
        try {
            const jsonStr = message.substring(message.indexOf('{'));
            const parsedRequest = JSON.parse(jsonStr);
            // Format just the key parameters
            return `Jupiter API Request: ${parsedRequest.inputMint.substring(0, 10)}... → ${parsedRequest.outputMint.substring(0, 10)}... | Amount: ${Number(parsedRequest.amount) / 1e6} USDC or ${Number(parsedRequest.amount) / 1e9} SOL`;
        }
        catch (e) {
            // If parsing fails, leave message unchanged
            return message;
        }
    }
    // For Jupiter quote results
    if (message.includes('Successfully received devnet quote')) {
        try {
            const jsonStr = message.substring(message.indexOf('{'));
            const parsedQuote = JSON.parse(jsonStr);
            // Format as a clean quote summary
            const inAmount = parsedQuote.inAmount;
            const outAmount = parsedQuote.outAmount;
            const inToken = parsedQuote.inputMint.includes('So111') ? 'SOL' : 'USDC';
            const outToken = parsedQuote.outputMint.includes('So111') ? 'SOL' : 'USDC';
            // Format based on token types
            let formattedMessage = '';
            if (inToken === 'SOL') {
                formattedMessage = `Jupiter Quote: ${Number(inAmount) / 1e9} SOL → ${Number(outAmount) / 1e6} USDC`;
            }
            else {
                formattedMessage = `Jupiter Quote: ${Number(inAmount) / 1e6} USDC → ${Number(outAmount) / 1e9} SOL`;
            }
            // Add price impact if significant
            if (parsedQuote.priceImpactPct > 0.001) {
                formattedMessage += ` | Impact: ${(parsedQuote.priceImpactPct * 100).toFixed(4)}%`;
            }
            return formattedMessage;
        }
        catch (e) {
            // If parsing fails, leave message unchanged
            return message;
        }
    }
    // For corrected values logs, make them more readable
    if (message.includes('CORRECTED Values')) {
        try {
            const matches = message.match(/actualBybitCost: ([\d.-]+), actualJupiterRevenue: ([\d.-]+), netProfit: ([\d.-]+)/);
            if (matches && matches.length === 4) {
                const [, bybitCost, jupiterRevenue, netProfit] = matches;
                const profitPct = (Number(netProfit) / Number(bybitCost) * 100).toFixed(4);
                return `Arbitrage: Buy SOL on Bybit ($${bybitCost}) → Sell on Jupiter ($${jupiterRevenue}) | Profit: $${netProfit} (${profitPct}%)`;
            }
            const matchesReverse = message.match(/actualBybitRevenue: ([\d.-]+), actualJupiterCost: ([\d.-]+), netProfit: ([\d.-]+)/);
            if (matchesReverse && matchesReverse.length === 4) {
                const [, bybitRevenue, jupiterCost, netProfit] = matchesReverse;
                const profitPct = (Number(netProfit) / Number(jupiterCost) * 100).toFixed(4);
                return `Arbitrage: Buy USDC on Jupiter ($${jupiterCost}) → Sell on Bybit ($${bybitRevenue}) | Profit: $${netProfit} (${profitPct}%)`;
            }
        }
        catch (e) {
            // If parsing fails, leave message unchanged
            return message;
        }
    }
    return message;
}
// Custom format for prettier console output
const prettyFormat = winston_1.default.format.printf(({ level, message, timestamp }) => {
    let formattedMessage = typeof message === 'string' ? formatJupiterMessage(message) : message;
    return `[${timestamp}] ${level.toUpperCase()}: ${formattedMessage}`;
});
// Performance logger for tracking latencies
exports.performanceLogger = {
    timers: new Map(),
    startTimer(label) {
        const timerId = `${label}-${Date.now()}`;
        this.timers.set(timerId, performance.now());
        return timerId;
    },
    endTimer(timerId, label) {
        const startTime = this.timers.get(timerId);
        if (startTime) {
            const duration = performance.now() - startTime;
            this.timers.delete(timerId);
            exports.logger.debug(`[PERF] ${label}: ${duration.toFixed(2)}ms`);
        }
    }
};
// Create a logger with custom format
exports.logger = winston_1.default.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: winston_1.default.format.combine(winston_1.default.format.timestamp({
        format: 'YYYY-MM-DD HH:mm:ss'
    }), prettyFormat),
    transports: [
        // Console logger
        new winston_1.default.transports.Console(),
        // File logger for all logs
        new winston_1.default.transports.File({
            filename: path_1.default.join(logsDir, 'app.log'),
            maxsize: 5242880, // 5MB
            maxFiles: 5,
        }),
        // Separate file for errors
        new winston_1.default.transports.File({
            filename: path_1.default.join(logsDir, 'error.log'),
            level: 'error',
            maxsize: 5242880, // 5MB
            maxFiles: 5,
        })
    ]
});
