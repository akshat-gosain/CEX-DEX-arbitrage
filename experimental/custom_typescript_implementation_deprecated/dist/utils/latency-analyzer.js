"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LatencyAnalyzer = void 0;
const logger_1 = require("./logger");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
class LatencyAnalyzer {
    constructor(outputFilename = 'latency-analysis.json') {
        this.records = [];
        this.outputPath = path_1.default.join(process.cwd(), 'logs', outputFilename);
    }
    /**
     * Adds a new latency record to the analyzer
     */
    addRecord(operation, duration, successful, details) {
        const record = {
            timestamp: new Date().toISOString(),
            operation,
            duration,
            successful,
            details
        };
        this.records.push(record);
        logger_1.logger.debug(`Latency record: ${operation} - ${duration}ms (${successful ? 'success' : 'failed'})`);
    }
    /**
     * Saves the latency records to a JSON file for further analysis
     */
    saveRecords() {
        try {
            const data = JSON.stringify({
                records: this.records,
                summary: this.generateSummary(),
                timestamp: new Date().toISOString()
            }, null, 2);
            fs_1.default.writeFileSync(this.outputPath, data);
            logger_1.logger.info(`Latency records saved to ${this.outputPath}`);
        }
        catch (error) {
            logger_1.logger.error(`Failed to save latency records: ${error}`);
        }
    }
    /**
     * Generates a statistical summary of the latency records
     */
    generateSummary() {
        const operations = [...new Set(this.records.map(r => r.operation))];
        const summary = {};
        operations.forEach(op => {
            const records = this.records.filter(r => r.operation === op);
            const durations = records.map(r => r.duration);
            if (durations.length === 0)
                return;
            const successful = records.filter(r => r.successful);
            const failed = records.filter(r => !r.successful);
            // Calculate statistics
            durations.sort((a, b) => a - b);
            const min = durations[0];
            const max = durations[durations.length - 1];
            const avg = durations.reduce((sum, val) => sum + val, 0) / durations.length;
            const median = durations[Math.floor(durations.length / 2)];
            // Calculate percentiles
            const p95 = durations[Math.floor(durations.length * 0.95)];
            const p99 = durations[Math.floor(durations.length * 0.99)];
            summary[op] = {
                count: durations.length,
                successCount: successful.length,
                failureCount: failed.length,
                successRate: successful.length / durations.length,
                min,
                max,
                avg,
                median,
                p95,
                p99
            };
        });
        return summary;
    }
    /**
     * Compares latency with provided Python implementation metrics
     */
    compareWithPython(pythonMetrics) {
        const comparison = {};
        const summary = this.generateSummary();
        Object.keys(summary).forEach(op => {
            if (pythonMetrics[op]) {
                const tsMetrics = summary[op];
                const pyMetrics = pythonMetrics[op];
                comparison[op] = {
                    typescript: {
                        avg: tsMetrics.avg,
                        p95: tsMetrics.p95
                    },
                    python: {
                        avg: pyMetrics.avg,
                        p95: pyMetrics.p95
                    },
                    improvement: {
                        avg: (pyMetrics.avg - tsMetrics.avg) / pyMetrics.avg * 100,
                        p95: (pyMetrics.p95 - tsMetrics.p95) / pyMetrics.p95 * 100
                    }
                };
            }
        });
        return comparison;
    }
    /**
     * Clears all recorded latency data
     */
    clearRecords() {
        this.records = [];
    }
}
exports.LatencyAnalyzer = LatencyAnalyzer;
