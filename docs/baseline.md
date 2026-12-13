# Baseline: the original agent

Results of the agent before we change anything. All numbers here are **Measured**, read from the `Done in...` line in Eve.

## Setup

| Setting | Value |
|---|---|
| Code version | `1b6a4a1`, agent unchanged |
| Model | `gpt-6-luna-fast`, through a ChatGPT subscription |
| Reasoning | `high` |
| Eve version | 0.88.0 |

## Runs

| # | Date | Request | Correct? | Input tokens | Output tokens | Total tokens | Time |
|---|---|---|---|---|---|---|---|
| 1 | 2026-12-13 | Brief's example | **No** | 558.3K | 2.5K | 560.8K | 1 min 35 s |

**Correct so far: 0 of 1.** Cached tokens and retries were not recorded.

For comparison, sending only `hi` used 37.3K input and 13 output tokens (5 s). It is not a test case.

## Run 1: the brief's example

Request: "i want 2kg of dry centella from france. which suppliers will give me the cheapest deal?"

| | Expected | Got |
|---|---|---|
| Suppliers | Juniper & Row (1.5 kg) and Stone Mill Botanicals (500 g) | François Nature |
| Total | $23.85 | About €106 |
| Source | Field & Petal, the supplier site | The public web |

**What happened:** the steps shown in Eve include Google, Bing and DuckDuckGo searches and real shop pages. None shows the supplier site being opened.

**First wrong step:** choosing where to look. The agent never reached reading offers or calculating a price, so this run says nothing about how well it does those.

**Cause:** to be filled in by the team.
