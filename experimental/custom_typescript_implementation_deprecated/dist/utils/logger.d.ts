import winston from 'winston';
export declare const performanceLogger: {
    timers: Map<string, number>;
    startTimer(label: string): string;
    endTimer(timerId: string, label: string): void;
};
export declare const logger: winston.Logger;
