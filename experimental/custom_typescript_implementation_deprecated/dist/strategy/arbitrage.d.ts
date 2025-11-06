import BigNumber from 'bignumber.js';
import { BybitConnector } from '../connectors/bybit';
import { JupiterConnector } from '../connectors/jupiter';
import { LatencyAnalyzer } from '../utils/latency-analyzer';
export interface ArbitrageConfig {
    baseToken: string;
    quoteToken: string;
    minProfitability: number;
    orderAmount: number;
    executionIntervalMs: number;
    monitorOnly?: boolean;
}
export interface ArbitrageOpportunity {
    direction: 'CEX_TO_DEX' | 'DEX_TO_CEX';
    profitPct: number;
    netProfit: BigNumber;
    bybitSide: 'Buy' | 'Sell';
    bybitPrice: BigNumber;
    jupiterPrice: BigNumber;
    baseAmount: BigNumber;
    quoteAmount: BigNumber;
    bybitFee: BigNumber;
    jupiterFee: BigNumber;
    totalFees: BigNumber;
}
export interface LatencyMetrics {
    bybitOrderbook: number;
    jupiterQuote: number;
    totalDetection: number;
    bybitExecution?: number;
    jupiterExecution?: number;
    totalExecution?: number;
}
export declare class ArbitrageStrategy {
    private bybit;
    private jupiter;
    private baseToken;
    private quoteToken;
    private minProfitability;
    private orderAmount;
    private executionIntervalMs;
    private isRunning;
    private lastOpportunityTime;
    private intervalId?;
    private latencyMetrics;
    private latencyAnalyzer?;
    private monitorOnly;
    constructor(bybit: BybitConnector, jupiter: JupiterConnector, config: ArbitrageConfig, latencyAnalyzer?: LatencyAnalyzer);
    start(): Promise<void>;
    stop(): void;
    private reportLatencyMetrics;
    private checkForArbitrageOpportunities;
    private calculateCexToDexOpportunity;
    private calculateDexToCexOpportunity;
    private executeArbitrage;
}
