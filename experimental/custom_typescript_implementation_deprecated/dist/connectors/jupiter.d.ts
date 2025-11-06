import BigNumber from 'bignumber.js';
export interface JupiterConfig {
    rpcUrl: string;
    privateKey: string;
    slippageBps: number;
    manualRouting: boolean;
    routePriority?: string[];
    feeOptimizationLevel?: 'none' | 'basic' | 'aggressive';
    forceDirectRoutes?: boolean;
}
export interface JupiterQuoteResult {
    price: BigNumber;
    outAmount: BigNumber;
    inAmount: BigNumber;
    fee: BigNumber;
    priceImpactPct: number;
    routeDetails?: string;
}
export declare class JupiterConnector {
    private connection;
    private keypair;
    private jupiterApi;
    private slippageBps;
    private manualRouting;
    private routePriority;
    private feeOptimizationLevel;
    private forceDirectRoutes;
    private tokenMap;
    private feeMetrics;
    private isDevnet;
    private initialized;
    private jupiterDevnetApiUrl;
    constructor(config: JupiterConfig);
    private initializeTokenMap;
    private ensureInitialized;
    private getTokenMint;
    /**
     * Get quotes from Jupiter with fee optimization
     */
    getQuote(inputToken: string, outputToken: string, amount: BigNumber, isBuy: boolean): Promise<JupiterQuoteResult>;
    /**
     * Get quotes from Jupiter's devnet API directly
     */
    private getDevnetQuote;
    /**
     * Generate a mock quote for testing purposes
     */
    private getMockQuote;
    /**
     * Process the quote response and calculate all relevant metrics
     */
    private processQuoteResponse;
    /**
     * Extract readable route details from Jupiter quote
     */
    private extractRouteDetails;
    /**
     * Execute swap on Jupiter with fee optimization
     */
    executeSwap(inputToken: string, outputToken: string, amount: BigNumber): Promise<string>;
    /**
     * Get fee optimization metrics
     */
    getFeeMetrics(): {
        avgFeePercent: number;
        totalFeesSavedUSD: number;
        totalFeePaid: BigNumber;
        totalAmountSwapped: BigNumber;
        totalFeesSaved: BigNumber;
        swapCount: number;
    };
}
