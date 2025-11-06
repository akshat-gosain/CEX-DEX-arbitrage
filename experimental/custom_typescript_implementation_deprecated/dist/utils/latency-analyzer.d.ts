export interface LatencyRecord {
    timestamp: string;
    operation: string;
    duration: number;
    successful: boolean;
    details?: string;
}
export declare class LatencyAnalyzer {
    private records;
    private outputPath;
    constructor(outputFilename?: string);
    /**
     * Adds a new latency record to the analyzer
     */
    addRecord(operation: string, duration: number, successful: boolean, details?: string): void;
    /**
     * Saves the latency records to a JSON file for further analysis
     */
    saveRecords(): void;
    /**
     * Generates a statistical summary of the latency records
     */
    private generateSummary;
    /**
     * Compares latency with provided Python implementation metrics
     */
    compareWithPython(pythonMetrics: Record<string, any>): Record<string, any>;
    /**
     * Clears all recorded latency data
     */
    clearRecords(): void;
}
