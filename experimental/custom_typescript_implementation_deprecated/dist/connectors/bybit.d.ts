import BigNumber from 'bignumber.js';
export interface BybitConfig {
    apiKey: string;
    apiSecret: string;
    testnet?: boolean;
    endpoint?: string;
    skipValidation?: boolean;
    monitorOnly?: boolean;
}
export interface OrderBookItem {
    price: BigNumber;
    quantity: BigNumber;
}
export interface OrderBook {
    bids: OrderBookItem[];
    asks: OrderBookItem[];
    timestamp: number;
}
export interface VWAPResult {
    price: BigNumber;
    quantity: BigNumber;
    fee: BigNumber;
}
export declare class BybitConnector {
    private client;
    private tradingPair;
    private lastOrderBookTimestamp;
    private feeRate;
    private isTestnet;
    private skipValidation;
    private monitorOnly;
    constructor(config: BybitConfig, tradingPair: string);
    private initializeConnector;
    private fetchTradingFee;
    getOrderBook(depth?: number): Promise<OrderBook>;
    calculateVWAP(orderBook: OrderBook, amount: BigNumber, isBuy: boolean): VWAPResult;
    executeOrder(side: 'Buy' | 'Sell', amount: string, price?: string): Promise<any>;
    getLatestPrice(): Promise<BigNumber>;
    isMonitoringOnly(): boolean;
}
