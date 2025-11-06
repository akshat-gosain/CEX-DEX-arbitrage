#!/usr/bin/env python3
import asyncio
import time
import statistics
import csv
import os
from datetime import datetime

import aiohttp
import numpy as np

# Constants
SOL_USDT_PAIR = "SOLUSDT"  # For Bybit
SOL_ADDRESS = "So11111111111111111111111111111111111111112"  # SOL token on Solana
USDC_ADDRESS = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"  # USDC token on Solana
USDT_ADDRESS = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"  # USDT token on Solana
TEST_ITERATIONS = 20
TEST_AMOUNT = 1  # Amount in SOL to test

# API URLs
BYBIT_API_URL = "https://api.bybit.com/v5/market/tickers"
JUPITER_API_URL = "https://quote-api.jup.ag/v6/quote"

async def measure_bybit_latency():
    """Measure latency to get SOL price from Bybit"""
    latencies = []
    prices = []
    
    async with aiohttp.ClientSession() as session:
        for _ in range(TEST_ITERATIONS):
            start_time = time.time()
            
            try:
                params = {
                    "category": "spot",
                    "symbol": SOL_USDT_PAIR
                }
                async with session.get(BYBIT_API_URL, params=params) as response:
                    if response.status == 200:
                        data = await response.json()
                        if data.get("retCode") == 0 and "result" in data:
                            tickers = data["result"]["list"]
                            if tickers:
                                # Record the last price
                                last_price = float(tickers[0]["lastPrice"])
                                prices.append(last_price)
                            else:
                                print("No ticker data found for SOL-USDT")
                    else:
                        print(f"Error fetching Bybit price: {response.status}")
            except Exception as e:
                print(f"Exception in Bybit request: {e}")
                continue
                
            end_time = time.time()
            latency = (end_time - start_time) * 1000  # Convert to ms
            latencies.append(latency)
            
            # Sleep to avoid rate limits
            await asyncio.sleep(0.5)
    
    # Filter out any failed requests
    if latencies:
        return {
            "min_latency": min(latencies),
            "max_latency": max(latencies),
            "avg_latency": statistics.mean(latencies),
            "median_latency": statistics.median(latencies),
            "p95_latency": np.percentile(latencies, 95),
            "p99_latency": np.percentile(latencies, 99),
            "std_dev": statistics.stdev(latencies) if len(latencies) > 1 else 0,
            "success_rate": len(latencies) / TEST_ITERATIONS,
            "avg_price": statistics.mean(prices) if prices else None
        }
    else:
        return {
            "min_latency": 0,
            "max_latency": 0,
            "avg_latency": 0,
            "median_latency": 0,
            "p95_latency": 0,
            "p99_latency": 0,
            "std_dev": 0,
            "success_rate": 0,
            "avg_price": None
        }

async def measure_jupiter_latency():
    """Measure latency to get SOL price from Jupiter using USDC"""
    latencies = []
    prices = []
    
    async with aiohttp.ClientSession() as session:
        for _ in range(TEST_ITERATIONS):
            start_time = time.time()
            
            try:
                params = {
                    "inputMint": SOL_ADDRESS,
                    "outputMint": USDC_ADDRESS,
                    "amount": int(TEST_AMOUNT * 1_000_000_000),  # SOL has 9 decimals
                    "slippageBps": 50  # 0.5% slippage
                }
                async with session.get(JUPITER_API_URL, params=params) as response:
                    if response.status == 200:
                        data = await response.json()
                        if "outAmount" in data:
                            # Calculate price in USDC
                            out_amount = int(data["outAmount"])
                            price = out_amount / (TEST_AMOUNT * 1_000_000)  # USDC has 6 decimals
                            prices.append(price)
                        else:
                            print(f"Error in Jupiter response: {data}")
                    else:
                        print(f"Error fetching Jupiter price: {response.status}")
            except Exception as e:
                print(f"Exception in Jupiter request: {e}")
                continue
                
            end_time = time.time()
            latency = (end_time - start_time) * 1000  # Convert to ms
            latencies.append(latency)
            
            # Sleep to avoid rate limits
            await asyncio.sleep(0.5)
    
    # Filter out any failed requests
    if latencies:
        return {
            "min_latency": min(latencies),
            "max_latency": max(latencies),
            "median_latency": statistics.median(latencies),
            "avg_latency": statistics.mean(latencies),
            "p95_latency": np.percentile(latencies, 95),
            "p99_latency": np.percentile(latencies, 99),
            "std_dev": statistics.stdev(latencies) if len(latencies) > 1 else 0,
            "success_rate": len(latencies) / TEST_ITERATIONS,
            "avg_price": statistics.mean(prices) if prices else None
        }
    else:
        return {
            "min_latency": 0,
            "max_latency": 0,
            "avg_latency": 0,
            "median_latency": 0,
            "p95_latency": 0,
            "p99_latency": 0,
            "std_dev": 0,
            "success_rate": 0,
            "avg_price": None
        }

async def measure_full_round_trip():
    """Measure latency for a full price check round trip (both exchanges)"""
    latencies = []
    
    async with aiohttp.ClientSession() as session:
        for _ in range(TEST_ITERATIONS):
            start_time = time.time()
            
            bybit_price = None
            jupiter_price = None
            
            # Bybit request
            try:
                params = {
                    "category": "spot",
                    "symbol": SOL_USDT_PAIR
                }
                async with session.get(BYBIT_API_URL, params=params) as response:
                    if response.status == 200:
                        data = await response.json()
                        if data.get("retCode") == 0 and "result" in data:
                            tickers = data["result"]["list"]
                            if tickers:
                                bybit_price = float(tickers[0]["lastPrice"])
            except Exception as e:
                print(f"Exception in Bybit request: {e}")
                continue
            
            # Jupiter request
            try:
                params = {
                    "inputMint": SOL_ADDRESS,
                    "outputMint": USDC_ADDRESS,
                    "amount": int(TEST_AMOUNT * 1_000_000_000),  # SOL has 9 decimals
                    "slippageBps": 50  # 0.5% slippage
                }
                async with session.get(JUPITER_API_URL, params=params) as response:
                    if response.status == 200:
                        data = await response.json()
                        if "outAmount" in data:
                            out_amount = int(data["outAmount"])
                            jupiter_price = out_amount / (TEST_AMOUNT * 1_000_000)  # USDC has 6 decimals
            except Exception as e:
                print(f"Exception in Jupiter request: {e}")
                continue
                
            # Only count successful round trips
            if bybit_price is not None and jupiter_price is not None:
                end_time = time.time()
                latency = (end_time - start_time) * 1000  # Convert to ms
                latencies.append(latency)
                
                # Calculate potential arbitrage opportunity (just for demo)
                price_diff_pct = (jupiter_price - bybit_price) / bybit_price * 100
                print(f"Price difference: {price_diff_pct:.2f}%")
            
            # Sleep to avoid rate limits
            await asyncio.sleep(0.5)
    
    # Filter out any failed requests
    if latencies:
        return {
            "min_latency": min(latencies),
            "max_latency": max(latencies),
            "avg_latency": statistics.mean(latencies),
            "median_latency": statistics.median(latencies),
            "p95_latency": np.percentile(latencies, 95),
            "p99_latency": np.percentile(latencies, 99),
            "std_dev": statistics.stdev(latencies) if len(latencies) > 1 else 0,
            "success_rate": len(latencies) / TEST_ITERATIONS
        }
    else:
        return {
            "min_latency": 0,
            "max_latency": 0,
            "avg_latency": 0,
            "median_latency": 0,
            "p95_latency": 0,
            "p99_latency": 0,
            "std_dev": 0,
            "success_rate": 0
        }

async def main():
    print("Running latency tests...")
    print(f"Test parameters: {TEST_ITERATIONS} iterations, {TEST_AMOUNT} SOL")
    
    print("\nTesting Bybit API latency...")
    bybit_results = await measure_bybit_latency()
    
    print("\nTesting Jupiter API latency...")
    jupiter_results = await measure_jupiter_latency()
    
    print("\nTesting full round trip latency...")
    round_trip_results = await measure_full_round_trip()
    
    # Display results
    print("\n----- RESULTS -----")
    print("\nBybit API Latency (ms):")
    print(f"Min: {bybit_results['min_latency']:.2f}")
    print(f"Max: {bybit_results['max_latency']:.2f}")
    print(f"Avg: {bybit_results['avg_latency']:.2f}")
    print(f"Median: {bybit_results['median_latency']:.2f}")
    print(f"P95: {bybit_results['p95_latency']:.2f}")
    print(f"P99: {bybit_results['p99_latency']:.2f}")
    print(f"Std Dev: {bybit_results['std_dev']:.2f}")
    print(f"Success Rate: {bybit_results['success_rate'] * 100:.2f}%")
    print(f"Avg SOL Price on Bybit: ${bybit_results['avg_price']:.2f}")
    
    print("\nJupiter API Latency (ms):")
    print(f"Min: {jupiter_results['min_latency']:.2f}")
    print(f"Max: {jupiter_results['max_latency']:.2f}")
    print(f"Avg: {jupiter_results['avg_latency']:.2f}")
    print(f"Median: {jupiter_results['median_latency']:.2f}")
    print(f"P95: {jupiter_results['p95_latency']:.2f}")
    print(f"P99: {jupiter_results['p99_latency']:.2f}")
    print(f"Std Dev: {jupiter_results['std_dev']:.2f}")
    print(f"Success Rate: {jupiter_results['success_rate'] * 100:.2f}%")
    print(f"Avg SOL Price on Jupiter: ${jupiter_results['avg_price']:.2f}")
    
    print("\nFull Round Trip Latency (ms):")
    print(f"Min: {round_trip_results['min_latency']:.2f}")
    print(f"Max: {round_trip_results['max_latency']:.2f}")
    print(f"Avg: {round_trip_results['avg_latency']:.2f}")
    print(f"Median: {round_trip_results['median_latency']:.2f}")
    print(f"P95: {round_trip_results['p95_latency']:.2f}")
    print(f"P99: {round_trip_results['p99_latency']:.2f}")
    print(f"Std Dev: {round_trip_results['std_dev']:.2f}")
    print(f"Success Rate: {round_trip_results['success_rate'] * 100:.2f}%")
    
    # Save results to CSV
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    results_dir = "results"
    os.makedirs(results_dir, exist_ok=True)
    
    with open(f"{results_dir}/latency_test_{timestamp}.csv", 'w', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['Metric', 'Bybit', 'Jupiter', 'Full Round Trip'])
        writer.writerow(['Min Latency (ms)', f"{bybit_results['min_latency']:.2f}", f"{jupiter_results['min_latency']:.2f}", f"{round_trip_results['min_latency']:.2f}"])
        writer.writerow(['Max Latency (ms)', f"{bybit_results['max_latency']:.2f}", f"{jupiter_results['max_latency']:.2f}", f"{round_trip_results['max_latency']:.2f}"])
        writer.writerow(['Avg Latency (ms)', f"{bybit_results['avg_latency']:.2f}", f"{jupiter_results['avg_latency']:.2f}", f"{round_trip_results['avg_latency']:.2f}"])
        writer.writerow(['Median Latency (ms)', f"{bybit_results['median_latency']:.2f}", f"{jupiter_results['median_latency']:.2f}", f"{round_trip_results['median_latency']:.2f}"])
        writer.writerow(['P95 Latency (ms)', f"{bybit_results['p95_latency']:.2f}", f"{jupiter_results['p95_latency']:.2f}", f"{round_trip_results['p95_latency']:.2f}"])
        writer.writerow(['P99 Latency (ms)', f"{bybit_results['p99_latency']:.2f}", f"{jupiter_results['p99_latency']:.2f}", f"{round_trip_results['p99_latency']:.2f}"])
        writer.writerow(['Std Dev (ms)', f"{bybit_results['std_dev']:.2f}", f"{jupiter_results['std_dev']:.2f}", f"{round_trip_results['std_dev']:.2f}"])
        writer.writerow(['Success Rate (%)', f"{bybit_results['success_rate'] * 100:.2f}", f"{jupiter_results['success_rate'] * 100:.2f}", f"{round_trip_results['success_rate'] * 100:.2f}"])
        writer.writerow(['Avg Price', f"{bybit_results['avg_price']:.2f}", f"{jupiter_results['avg_price']:.2f}", "N/A"])
    
    print(f"\nResults saved to {results_dir}/latency_test_{timestamp}.csv")

if __name__ == "__main__":
    asyncio.run(main()) 