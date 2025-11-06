#!/usr/bin/env python3
import asyncio
import time
import statistics
import csv
import os
import json
from datetime import datetime

import aiohttp
import numpy as np

# Constants
SOL_ADDRESS = "So11111111111111111111111111111111111111112"  # SOL token on Solana
USDC_ADDRESS = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"  # USDC token on Solana
USDT_ADDRESS = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"  # USDT token on Solana
TEST_ITERATIONS = 10
TEST_AMOUNT = 1  # Amount in SOL to test

# API URLs
JUPITER_QUOTE_URL = "https://quote-api.jup.ag/v6/quote"
JUPITER_SWAP_URL = "https://quote-api.jup.ag/v6/swap"

async def test_jupiter_auto_routing(session):
    """Test Jupiter's auto routing feature (default 0.1% fee)"""
    try:
        params = {
            "inputMint": SOL_ADDRESS,
            "outputMint": USDC_ADDRESS,
            "amount": int(TEST_AMOUNT * 1_000_000_000),  # SOL has 9 decimals
            "slippageBps": 50  # 0.5% slippage
        }
        async with session.get(JUPITER_QUOTE_URL, params=params) as response:
            if response.status == 200:
                data = await response.json()
                if "outAmount" in data:
                    out_amount = int(data["outAmount"])
                    price = out_amount / (TEST_AMOUNT * 1_000_000)  # USDC has 6 decimals
                    route_plan = data.get("routePlan", [])
                    
                    # Extract fees information
                    fee_info = {
                        "out_amount": out_amount,
                        "price_per_sol": price,
                        "route_count": len(route_plan)
                    }
                    
                    # Extract marketInfos if available
                    market_infos = []
                    for step in route_plan:
                        if "marketInfos" in step:
                            for market in step["marketInfos"]:
                                market_infos.append({
                                    "label": market.get("label", "Unknown"),
                                    "fee_bps": market.get("feeBps", 0)
                                })
                    
                    fee_info["market_infos"] = market_infos
                    return fee_info
                else:
                    print(f"Error in Jupiter auto routing response: {data}")
            else:
                print(f"Error fetching Jupiter auto routing: {response.status}")
    except Exception as e:
        print(f"Exception in Jupiter auto routing request: {e}")
    
    return None

async def test_jupiter_manual_routing(session, only_direct=True, excluded_dexes=None):
    """Test Jupiter with manual routing options to avoid the 0.1% fee"""
    try:
        params = {
            "inputMint": SOL_ADDRESS,
            "outputMint": USDC_ADDRESS,
            "amount": int(TEST_AMOUNT * 1_000_000_000),  # SOL has 9 decimals
            "slippageBps": 50,  # 0.5% slippage
            "onlyDirectRoutes": "true" if only_direct else "false"  # String literals for boolean values
        }
        
        if excluded_dexes:
            params["excludeDexes"] = ",".join(excluded_dexes)  # Join excluded dexes with commas
            
        async with session.get(JUPITER_QUOTE_URL, params=params) as response:
            if response.status == 200:
                data = await response.json()
                if "outAmount" in data:
                    out_amount = int(data["outAmount"])
                    price = out_amount / (TEST_AMOUNT * 1_000_000)  # USDC has 6 decimals
                    route_plan = data.get("routePlan", [])
                    
                    # Extract fees information
                    fee_info = {
                        "out_amount": out_amount,
                        "price_per_sol": price,
                        "route_count": len(route_plan),
                        "only_direct": only_direct,
                        "excluded_dexes": excluded_dexes
                    }
                    
                    # Extract marketInfos if available
                    market_infos = []
                    for step in route_plan:
                        if "marketInfos" in step:
                            for market in step["marketInfos"]:
                                market_infos.append({
                                    "label": market.get("label", "Unknown"),
                                    "fee_bps": market.get("feeBps", 0)
                                })
                    
                    fee_info["market_infos"] = market_infos                    
                    return fee_info
                else:
                    print(f"Error in Jupiter manual routing response: {data}")
            else:
                print(f"Error fetching Jupiter manual routing: {response.status}")
                if response.status != 200:
                    print(f"Response content: {await response.text()}")
    except Exception as e:
        print(f"Exception in Jupiter manual routing request: {e}")
    
    return None

async def analyze_all_available_dexes(session):
    """Get a list of all DEXes available on Jupiter for this pair"""
    try:
        params = {
            "inputMint": SOL_ADDRESS,
            "outputMint": USDC_ADDRESS,
            "amount": int(TEST_AMOUNT * 1_000_000_000),  # SOL has 9 decimals
            "slippageBps": 50  # 0.5% slippage
        }
        async with session.get(JUPITER_QUOTE_URL, params=params) as response:
            if response.status == 200:
                data = await response.json()
                if "routePlan" in data:
                    route_plan = data["routePlan"]
                    
                    all_dexes = set()
                    for step in route_plan:
                        if "marketInfos" in step:
                            for market in step["marketInfos"]:
                                if "label" in market:
                                    all_dexes.add(market["label"])
                    
                    return list(all_dexes)
                else:
                    print(f"Error in Jupiter DEX analysis response: {data}")
            else:
                print(f"Error fetching Jupiter DEX analysis: {response.status}")
    except Exception as e:
        print(f"Exception in Jupiter DEX analysis request: {e}")
    
    return []

async def test_route_combinations(session, all_dexes):
    """Test different DEX routing combinations to find optimal fee path"""
    results = []
    
    # Test with default routing
    print("\nTesting default routing...")
    default_result = await test_jupiter_auto_routing(session)
    if default_result:
        default_result["name"] = "Default Auto-Routing"
        results.append(default_result)
        print(f"Default route - Price: ${default_result['price_per_sol']:.6f}, Routes: {default_result['route_count']}")
        
        # Print markets used in default routing
        if "market_infos" in default_result:
            markets = [market["label"] for market in default_result["market_infos"]]
            print(f"  Markets used: {', '.join(markets)}")
    
    # Test direct routes only
    print("\nTesting direct routes only...")
    direct_result = await test_jupiter_manual_routing(session, only_direct=True)
    if direct_result:
        direct_result["name"] = "Direct Routes Only"
        results.append(direct_result)
        print(f"Direct routes - Price: ${direct_result['price_per_sol']:.6f}, Routes: {direct_result['route_count']}")
        
        # Print markets used in direct routing
        if "market_infos" in direct_result:
            markets = [market["label"] for market in direct_result["market_infos"]]
            print(f"  Markets used: {', '.join(markets)}")
    
    # Only proceed with excluding DEXes if we found any in the initial analysis
    high_fee_dexes = []
    for dex in all_dexes:
        if dex in ["Jupiter", "Meteora"]:
            high_fee_dexes.append(dex)
    
    # Test excluding high-fee DEXes one by one
    if high_fee_dexes:
        print("\nTesting by excluding DEXes with high fees...")
        
        for dex in high_fee_dexes:
            print(f"Testing with {dex} excluded...")
            excluded_result = await test_jupiter_manual_routing(session, only_direct=False, excluded_dexes=[dex])
            if excluded_result:
                excluded_result["name"] = f"Excluding {dex}"
                results.append(excluded_result)
                print(f"Excluding {dex} - Price: ${excluded_result['price_per_sol']:.6f}, Routes: {excluded_result['route_count']}")
                
                # Print markets used
                if "market_infos" in excluded_result:
                    markets = [market["label"] for market in excluded_result["market_infos"]]
                    print(f"  Markets used: {', '.join(markets)}")
        
        # Test excluding all high-fee DEXes if we found more than one
        if len(high_fee_dexes) > 1:
            print(f"\nTesting with all high-fee DEXes excluded...")
            all_excluded_result = await test_jupiter_manual_routing(session, only_direct=False, excluded_dexes=high_fee_dexes)
            if all_excluded_result:
                all_excluded_result["name"] = f"Excluding All High-Fee DEXes"
                results.append(all_excluded_result)
                print(f"Excluding all high-fee DEXes - Price: ${all_excluded_result['price_per_sol']:.6f}, Routes: {all_excluded_result['route_count']}")
                
                # Print markets used
                if "market_infos" in all_excluded_result:
                    markets = [market["label"] for market in all_excluded_result["market_infos"]]
                    print(f"  Markets used: {', '.join(markets)}")
    
    return results

async def main():
    print("Running Jupiter fee optimization tests...")
    print(f"Test parameters: {TEST_ITERATIONS} iterations, {TEST_AMOUNT} SOL")
    
    async with aiohttp.ClientSession() as session:
        # Step 1: Find all available DEXes
        print("\nAnalyzing available DEXes...")
        all_dexes = await analyze_all_available_dexes(session)
        print(f"Found DEXes: {', '.join(all_dexes) if all_dexes else 'None found'}")
        
        if not all_dexes:
            print("No DEXes found. Running a test quote to see raw response...")
            params = {
                "inputMint": SOL_ADDRESS,
                "outputMint": USDC_ADDRESS,
                "amount": int(TEST_AMOUNT * 1_000_000_000)
            }
            async with session.get(JUPITER_QUOTE_URL, params=params) as response:
                if response.status == 200:
                    data = await response.json()
                    print(f"Sample quote response: {json.dumps(data, indent=2)}")
                    
                    # Look for route information in a different format
                    if "routePlan" in data:
                        for idx, step in enumerate(data["routePlan"]):
                            print(f"Route step {idx}: {step}")
                
        # Step 2: Test different routing strategies
        routing_results = []
        for i in range(TEST_ITERATIONS):
            print(f"\nIteration {i+1}/{TEST_ITERATIONS}")
            iteration_results = await test_route_combinations(session, all_dexes)
            routing_results.append(iteration_results)
            
            # Sleep to avoid rate limits
            await asyncio.sleep(1)
        
        # Step 3: Analyze and summarize results
        print("\n----- SUMMARY RESULTS -----")
        
        # Flatten all results
        all_results = []
        for iteration in routing_results:
            all_results.extend(iteration)
        
        if not all_results:
            print("No routing results collected. Cannot proceed with analysis.")
            return
        
        # Calculate averages for each routing strategy
        summary = {}
        for result in all_results:
            name = result["name"]
            if name not in summary:
                summary[name] = {
                    "prices": [],
                    "routes": [],
                    "out_amounts": []
                }
            
            summary[name]["prices"].append(result["price_per_sol"])
            summary[name]["routes"].append(result["route_count"])
            summary[name]["out_amounts"].append(result["out_amount"])
        
        # Print summary
        print("\nRouting Strategy Comparison:")
        best_strategy = None
        best_avg_price = 0
        
        for name, data in summary.items():
            if not data["prices"]:
                continue
                
            avg_price = statistics.mean(data["prices"])
            avg_routes = statistics.mean(data["routes"])
            avg_amount = statistics.mean(data["out_amounts"])
            
            print(f"\n{name}:")
            print(f"  Avg Price per SOL: ${avg_price:.6f}")
            print(f"  Avg Routes Count: {avg_routes:.1f}")
            print(f"  Avg Output Amount: {avg_amount:.1f} USDC")
            
            # Track best strategy (highest output amount)
            if avg_amount > best_avg_price:
                best_avg_price = avg_amount
                best_strategy = name
        
        if best_strategy:
            print(f"\nBest strategy: {best_strategy} with avg output of {best_avg_price:.1f} USDC")
            
            # Calculate fee savings compared to default routing
            if "Default Auto-Routing" in summary and best_strategy != "Default Auto-Routing":
                default_amount = statistics.mean(summary["Default Auto-Routing"]["out_amounts"])
                savings_amount = best_avg_price - default_amount
                savings_percent = (savings_amount / default_amount) * 100
                print(f"Fee savings: {savings_amount:.6f} USDC ({savings_percent:.4f}%)")
        
        # Save results to CSV and JSON
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        results_dir = "results"
        os.makedirs(results_dir, exist_ok=True)
        
        # Save detailed results as JSON
        with open(f"{results_dir}/fee_test_detailed_{timestamp}.json", 'w') as f:
            # Make JSON serializable by converting to dict
            serializable_results = []
            for iteration in routing_results:
                serializable_iteration = []
                for result in iteration:
                    # Create a copy with only serializable values
                    serializable_result = {k: v for k, v in result.items() if isinstance(v, (str, int, float, list, dict)) or v is None}
                    serializable_iteration.append(serializable_result)
                serializable_results.append(serializable_iteration)
            
            json.dump(serializable_results, f, indent=2)
        
        # Save summary as CSV
        with open(f"{results_dir}/fee_test_summary_{timestamp}.csv", 'w', newline='') as f:
            writer = csv.writer(f)
            writer.writerow(['Strategy', 'Avg Price', 'Avg Routes', 'Avg Output Amount', 'Savings vs Default (%)'])
            
            default_amount = 0
            if "Default Auto-Routing" in summary and summary["Default Auto-Routing"]["out_amounts"]:
                default_amount = statistics.mean(summary["Default Auto-Routing"]["out_amounts"])
            
            for name, data in summary.items():
                if not data["prices"]:
                    continue
                    
                avg_price = statistics.mean(data["prices"])
                avg_routes = statistics.mean(data["routes"])
                avg_amount = statistics.mean(data["out_amounts"])
                
                savings_percent = 0
                if name != "Default Auto-Routing" and default_amount > 0:
                    savings_percent = ((avg_amount - default_amount) / default_amount) * 100
                
                writer.writerow([
                    name, 
                    f"{avg_price:.6f}", 
                    f"{avg_routes:.1f}", 
                    f"{avg_amount:.1f}",
                    f"{savings_percent:.4f}" if name != "Default Auto-Routing" else "0.0000"
                ])
        
        print(f"\nResults saved to {results_dir}/fee_test_summary_{timestamp}.csv")
        print(f"Detailed results saved to {results_dir}/fee_test_detailed_{timestamp}.json")

if __name__ == "__main__":
    asyncio.run(main()) 